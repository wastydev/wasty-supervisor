import { ValidationError } from '../core/errors.js';
import { baseEmbed, field } from '../ui/embeds.js';

const DAY_MS = 86400000;

// Saf yardımcı: puanı karşılayan en yüksek rütbe indeksini döner (-1 = hiçbiri).
export function computeTargetRankIndex(ranks, points) {
  const sorted = [...ranks].sort((a, b) => a.minPoints - b.minPoints);
  let idx = -1;
  for (let i = 0; i < sorted.length; i += 1) {
    if (points >= sorted[i].minPoints) idx = i;
  }
  return idx;
}

export class RankService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  getRanks() {
    return [...this.config.roles.ranks].sort((a, b) => a.minPoints - b.minPoints);
  }

  rankByIndex(idx) {
    const ranks = this.getRanks();
    return idx >= 0 && idx < ranks.length ? ranks[idx] : null;
  }

  targetRankIndex(points) {
    return computeTargetRankIndex(this.getRanks(), points);
  }

  // Üyenin puanına göre rütbesini Discord rolleriyle senkronlar.
  async sync(guildId, userId, { memberRow = null, now = Date.now(), reason = null } = {}) {
    const member = memberRow || this.services.xp.getMember(guildId, userId);
    if (!member) return { changed: false };

    const target = this.targetRankIndex(member.points);
    const current = member.rank_index;
    const onHold = member.promotion_hold_until && Number(member.promotion_hold_until) > now;

    if (target > current && !onHold) {
      return this._applyRank(guildId, userId, target, member, now, { reason });
    }
    if (target < current && this.config.roles.demoteOnPointLoss) {
      return this._applyRank(guildId, userId, target, member, now, { reason });
    }
    return { changed: false, from: current, to: current };
  }

  // Pasiflik nedeniyle bir kademe düşür ve terfi bekletmesi uygula.
  async demote(guildId, userId, { actorId = null, now = Date.now() } = {}) {
    const member = this.services.xp.getMember(guildId, userId);
    if (!member || member.rank_index <= 0) return { changed: false };
    const oldRank = this.rankByIndex(member.rank_index);
    const newIdx = member.rank_index - 1;
    const result = await this._applyRank(guildId, userId, newIdx, member, now, {
      reason: 'inactivity_demote',
      logPromotion: false,
    });
    if (result.changed) {
      const holdDays = this.config.inactivity.demotionHoldDays || 7;
      this.db
        .prepare('UPDATE members SET promotion_hold_until = ? WHERE guild_id = ? AND user_id = ?')
        .run(now + holdDays * DAY_MS, guildId, userId);
      await this._announceDemotion(userId, oldRank, this.rankByIndex(newIdx), actorId);
    }
    return result;
  }

  async _announceDemotion(userId, fromRank, toRank, actorId) {
    const channelId = this.config.channels?.promotionLog;
    const discord = this.services.discord;
    if (!channelId || !discord || !discord.sendMessage) return;
    try {
      const embed = baseEmbed({
        variant: 'danger',
        title: '⚠️ Rütbe Düşürüldü',
        description: `<@${userId}> rütbesi düşürüldü.`,
        fields: [
          field('⬇️ Önceki', fromRank?.label || '—', true),
          field('⬇️ Yeni', toRank?.label || '—', true),
          ...(actorId ? [field('🛡️ İşlem', `<@${actorId}>`, true)] : []),
        ],
      });
      await discord.sendMessage(channelId, { embeds: [embed] });
    } catch (err) {
      this.services.logger?.warn?.('Rütbe düşürme bildirimi gönderilemedi:', err?.message || err);
    }
  }

  // Rütbeyi doğrudan belirlenen indekse çeker (sıfırlama/senkron için).
  async forceRank(guildId, userId, targetIdx, { actorId: _actorId = null, now = Date.now() } = {}) {
    const member = this.services.xp.getMember(guildId, userId);
    if (!member) return { changed: false };
    return this._applyRank(guildId, userId, targetIdx, member, now, {
      reason: 'manual_sync',
      logPromotion: false,
    });
  }

  async _applyRank(
    guildId,
    userId,
    targetIdx,
    member,
    now,
    { reason: _reason = null, logPromotion = true } = {},
  ) {
    const ranks = this.getRanks();
    if (targetIdx < 0 || targetIdx >= ranks.length) {
      throw new ValidationError('Geçersiz hedef rütbe indeksi.');
    }
    const targetRank = ranks[targetIdx];
    const currentRank = this.rankByIndex(member.rank_index);
    if (currentRank && currentRank.key === targetRank.key) {
      return { changed: false, from: currentRank.key, to: targetRank.key };
    }
    const fromKey = currentRank ? currentRank.key : null;

    // Terfi kaydını önceden yaz (benzersizlik ile tekilleştirilir).
    if (logPromotion) {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO promotions
             (guild_id, user_id, rank_key, from_key, status, created_at)
           VALUES (?, ?, ?, ?, 'pending', ?)`,
        )
        .run(guildId, userId, targetRank.key, fromKey, now);
    }

    const rankRoleIds = ranks.map((r) => r.id).filter(Boolean);
    const addIds = targetRank.id ? [targetRank.id] : [];
    const removeIds = rankRoleIds.filter((id) => id !== targetRank.id);

    const discord = this.services.discord;
    // Discord işlemi başarısız olursa puan kaybolmaz; hata çağırana iletilir,
    // kayıt pending kalır ve yeniden denenir.
    for (const id of addIds) {
      await discord.addRole(userId, id);
    }
    if (removeIds.length) {
      await discord.removeRoles(userId, removeIds);
    }

    this.db
      .prepare(
        'UPDATE members SET rank_index = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?',
      )
      .run(targetIdx, now, guildId, userId);

    if (logPromotion) {
      this.db
        .prepare(
          `UPDATE promotions SET status = 'applied', applied_at = ?,
             from_key = ? WHERE guild_id = ? AND user_id = ? AND rank_key = ?`,
        )
        .run(now, fromKey, guildId, userId, targetRank.key);
    }

    // Personel önbelleği rol değişiminden sonra tazelensin.
    try {
      this.services.discord?.invalidateStaffCache?.();
    } catch {
      /* önbellek temizliği kritik değil */
    }

    if (logPromotion) {
      await this._announcePromotion(userId, targetRank, fromKey);
    }

    return { changed: true, from: fromKey, to: targetRank.key };
  }

  async _announcePromotion(userId, targetRank, fromKey) {
    const channelId = this.config.channels?.promotionLog;
    const discord = this.services.discord;
    if (!channelId || !discord || !discord.sendMessage) return;
    const prev = this.rankByKey(fromKey);
    const fromLabel = prev ? prev.label : 'Yetkisiz';
    try {
      const embed = baseEmbed({
        variant: 'success',
        title: '🎉 Rütbe Terfisi',
        description: `<@${userId}> rütbe atladı!`,
        fields: [field('⬆️ Önceki', fromLabel, true), field('⬆️ Yeni', targetRank.label, true)],
      });
      await discord.sendMessage(channelId, { embeds: [embed] });
    } catch (err) {
      this.services.logger?.warn?.('Terfi bildirimi gönderilemedi:', err?.message || err);
    }
  }

  rankByKey(key) {
    if (!key) return null;
    return this.getRanks().find((r) => r.key === key) || null;
  }

  // Başarısız kalmış (pending) terfi kayıtlarını yeniden uygulamayı dener.
  async retryPending(guildId, now = Date.now()) {
    const ranks = this.getRanks();
    const rows = this.db
      .prepare("SELECT * FROM promotions WHERE guild_id = ? AND status = 'pending' ORDER BY id ASC")
      .all(guildId);
    let applied = 0;
    for (const row of rows) {
      const targetIdx = ranks.findIndex((r) => r.key === row.rank_key);
      if (targetIdx < 0) continue;
      const member = this.services.xp.getMember(guildId, row.user_id);
      if (!member) continue;
      if (member.rank_index === targetIdx) {
        this.db
          .prepare("UPDATE promotions SET status = 'applied', applied_at = ? WHERE id = ?")
          .run(now, row.id);
        continue;
      }
      if (targetIdx < member.rank_index) continue;
      try {
        const res = await this._applyRank(guildId, row.user_id, targetIdx, member, now, {
          reason: 'retry_pending',
          logPromotion: true,
        });
        if (res.changed) applied += 1;
      } catch (err) {
        this.services.logger?.warn?.(
          `Bekleyen terfi yeniden denenemedi (${row.user_id} -> ${row.rank_key}):`,
          err?.message || err,
        );
      }
    }
    return { checked: rows.length, applied };
  }
}
