import { dateKey, weekStartMs, daysBetween } from '../core/time.js';
import { baseEmbed } from '../ui/embeds.js';

// Pasiflik radarı: hareketsiz/minimumu tutturamayan yetkilileri tespit eder.
export class InactivityService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  async _staffIds() {
    const discord = this.services.discord;
    if (!discord) return [];
    if (typeof discord.staffUserIds === 'function') {
      const ids = await discord.staffUserIds();
      return [...(ids || [])];
    }
    if (typeof discord.staffUserIdsSync === 'function') {
      return [...(discord.staffUserIdsSync() || [])];
    }
    return [];
  }

  async runDaily(guildId, now = Date.now()) {
    const cfg = this.config.inactivity;
    if (!cfg.enabled) return { actions: [] };

    const tz = this.config.timezone;
    const today = dateKey(now, tz);
    const staffIds = await this._staffIds();
    const actions = [];

    for (const userId of staffIds) {
      if (this.services.leave.isOnLeave(guildId, userId, now)) continue;

      let member = this.services.xp.getMember(guildId, userId);
      if (!member) continue;

      // staff_since yoksa ilk defa görüyoruz; başlangıç say ve bu turda atla.
      if (!member.staff_since) {
        this.db
          .prepare('UPDATE members SET staff_since = ? WHERE guild_id = ? AND user_id = ?')
          .run(now, guildId, userId);
        member.staff_since = now;
      }
      const tenureDays = daysBetween(dateKey(member.staff_since, tz), today);
      if (tenureDays < cfg.staffTenureDays) continue;

      const lastActivity = member.last_xp_at || member.staff_since;
      const inactiveDays = daysBetween(dateKey(lastActivity, tz), today);

      let stage = null;
      if (inactiveDays >= cfg.criticalAfterDays) stage = 'critical';
      else if (inactiveDays >= cfg.warnAfterDays) stage = 'warn';
      if (!stage) continue;

      const inserted = this._recordAction(guildId, userId, stage, lastActivity, now);
      if (!inserted) continue;

      actions.push({ userId, stage, inactiveDays });
      try {
        if (cfg.mode === 'demote' && stage === 'critical') {
          await this.services.rank.demote(guildId, userId, { now });
        }
        if (cfg.mode === 'warn' || cfg.mode === 'demote') {
          await this._dm(guildId, userId, stage, inactiveDays);
        }
      } catch (err) {
        this.services.logger?.error?.(`Pasiflik aksiyonu uygulanamadı (${userId}):`, err);
      }
    }

    if (actions.length) await this._report('daily', actions, now);
    return { actions };
  }

  async runWeekly(guildId, now = Date.now()) {
    const cfg = this.config.inactivity;
    if (!cfg.enabled) return { actions: [] };
    if (!cfg.weeklyMinimumPoints) return { actions: [] };

    const tz = this.config.timezone;
    const wkStart = weekStartMs(now, tz);
    const staffIds = await this._staffIds();
    const actions = [];

    for (const userId of staffIds) {
      if (this.services.leave.isOnLeave(guildId, userId, now)) continue;
      const member = this.services.xp.getMember(guildId, userId);
      if (!member) continue;
      if (!member.staff_since) continue;
      const tenureDays = daysBetween(dateKey(member.staff_since, tz), dateKey(now, tz));
      if (tenureDays < cfg.staffTenureDays) continue;

      const weeklyPoints = this.services.stats.breakdown(guildId, userId, wkStart, now).total;
      if (weeklyPoints >= cfg.weeklyMinimumPoints) continue;

      const inserted = this._recordAction(guildId, userId, 'weekly', wkStart, now);
      if (!inserted) continue;

      actions.push({ userId, stage: 'weekly', weeklyPoints });
      if (cfg.mode === 'warn' || cfg.mode === 'demote') {
        try {
          await this._dm(guildId, userId, 'weekly', weeklyPoints);
        } catch (err) {
          this.services.logger?.error?.(`Haftalık pasiflik DM hatası (${userId}):`, err);
        }
      }
    }

    if (actions.length) await this._report('weekly', actions, now);
    return { actions };
  }

  _recordAction(guildId, userId, stage, episodeStart, now) {
    const existing = this.db
      .prepare(
        'SELECT 1 FROM radar_actions WHERE guild_id = ? AND user_id = ? AND stage = ? AND episode_start = ?',
      )
      .get(guildId, userId, stage, episodeStart);
    if (existing) return false;
    this.db
      .prepare(
        'INSERT INTO radar_actions (guild_id, user_id, stage, episode_start, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(guildId, userId, stage, episodeStart, now);
    return true;
  }

  async _dm(guildId, userId, stage, value) {
    const prefs = this.services.preferences;
    if (prefs && !prefs.shouldNotify(guildId, userId, 'inactivity')) return;
    const discord = this.services.discord;
    if (!discord || !discord.dm) return;
    const msg =
      stage === 'weekly'
        ? `⚠️ Bu haftaki aktiviteniz minimum hedefin altında (${value} puan). Lütfen aktifliğinizi artırın.`
        : `⚠️ ${value} gündür aktif değilsiniz. Pasiflik durumunuz yönetime raporlandı.`;
    await discord.dm(userId, msg);
  }

  async _report(kind, actions, _now) {
    const channelId = this.config.channels.inactivityLog;
    const discord = this.services.discord;
    if (!channelId || !discord || !discord.sendMessage) return;

    const lines = actions.map((a) => {
      if (a.stage === 'weekly') {
        return `<@${a.userId}> — haftalık **${a.weeklyPoints}** puan (min. altında)`;
      }
      const label = a.stage === 'critical' ? '🔴 Kritik' : '🟡 Uyarı';
      return `<@${a.userId}> — ${label} (${a.inactiveDays} gün pasif)`;
    });

    const title = kind === 'daily' ? 'Pasiflik Raporu (Günlük)' : 'Haftalık Hedef Raporu';
    const embed = baseEmbed({
      variant: kind === 'daily' ? 'warning' : 'info',
      title: `📋 ${title}`,
      description: lines.length ? lines.join('\n') : 'Raporlanacak yetkili yok.',
      footer: `${actions.length} yetkili`,
    });
    await discord.sendMessage(channelId, { embeds: [embed] });
  }
}
