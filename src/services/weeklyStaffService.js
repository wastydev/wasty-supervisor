import { weekStartMs, dateKey } from '../core/time.js';
import { baseEmbed, field } from '../ui/embeds.js';

const DAY_MS = 86400000;

// Haftanın yetkilisi: tamamlanan hafta için kazananı belirler ve duyurur.
export class WeeklyStaffService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  // Değerlendirilen (önceki) hafta aralığını döner.
  _range(now) {
    const end = weekStartMs(now, this.config.timezone);
    const start = end - 7 * DAY_MS;
    return { start, end, weekKey: dateKey(start, this.config.timezone) };
  }

  async run(guildId, now = Date.now()) {
    const cfg = this.config.weeklyStaff;
    if (!cfg.enabled) return { winner: null };

    const { start, end, weekKey } = this._range(now);

    const existing = this.db
      .prepare('SELECT 1 FROM weekly_winners WHERE guild_id = ? AND week_key = ?')
      .get(guildId, weekKey);
    if (existing) return { winner: null, alreadyDone: true };

    const discord = this.services.discord;
    let staffIds = [];
    if (discord && typeof discord.staffUserIds === 'function') {
      staffIds = [...((await discord.staffUserIds()) || [])];
    } else if (discord && typeof discord.staffUserIdsSync === 'function') {
      staffIds = [...(discord.staffUserIdsSync() || [])];
    }
    const stats = this.services.stats;

    const candidates = [];
    for (const userId of staffIds) {
      const points = stats.breakdown(guildId, userId, start, end).total;
      if (points < cfg.minPoints) continue;
      const registrations = stats.registerCount(guildId, userId, start, end);
      if (registrations < cfg.minRegistrations) continue;
      const validInvites = stats.validInvitesInPeriod(guildId, userId, start, end);
      const voiceSeconds = stats.voiceSeconds(guildId, userId, start, end);
      const messages = stats.messageCount(guildId, userId, start, end);
      candidates.push({ userId, points, registrations, validInvites, voiceSeconds, messages });
    }

    let winner = null;
    if (candidates.length) {
      candidates.sort((a, b) => {
        return (
          b.points - a.points ||
          b.registrations - a.registrations ||
          b.validInvites - a.validInvites ||
          b.voiceSeconds - a.voiceSeconds ||
          b.messages - a.messages ||
          (a.userId < b.userId ? -1 : 1)
        );
      });
      winner = candidates[0];
    }

    if (winner) {
      this.db
        .prepare(
          `INSERT INTO weekly_winners (guild_id, week_key, user_id, points, registrations, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(guildId, weekKey, winner.userId, winner.points, winner.registrations, now);

      // Önceki kazananın özel rolünü al.
      const roleId = this.config.roles.weeklyStaffRoleId;
      if (roleId) {
        const prev = this.db
          .prepare(
            `SELECT user_id FROM weekly_winners WHERE guild_id = ? AND week_key != ? ORDER BY id DESC LIMIT 1`,
          )
          .get(guildId, weekKey);
        if (prev && prev.user_id && prev.user_id !== winner.userId) {
          await discord.removeRole(prev.user_id, roleId);
        }
        await discord.addRole(winner.userId, roleId);
      }

      await this._announce(guildId, winner, weekKey);
    } else {
      await this._announceEmpty(guildId, weekKey);
    }

    return { winner, alreadyDone: false };
  }

  async _announce(_guildId, winner, _weekKey) {
    const channelId = this.config.channels.weeklyLog;
    const discord = this.services.discord;
    if (!channelId || !discord || !discord.sendMessage) return;

    const embed = baseEmbed({
      variant: 'accent',
      title: '🏆 Haftanın Yetkilisi',
      description: `<@${winner.userId}> bu haftanın yıldızı!`,
      fields: [
        field('⭐ Puan', `**${winner.points}**`, true),
        field('📝 Kayıt', `**${winner.registrations}**`, true),
        field('✉️ Davet', `**${winner.validInvites}**`, true),
        field('🎙️ Ses', `**${Math.round(winner.voiceSeconds / 60)} dk**`, true),
        field('💬 Mesaj', `**${winner.messages}**`, true),
      ],
    });

    const message = await discord.sendMessage(channelId, { embeds: [embed] });
    if (message && discord.pin) await discord.pin(message);
  }

  async _announceEmpty(_guildId, _weekKey) {
    const channelId = this.config.channels.weeklyLog;
    const discord = this.services.discord;
    if (!channelId || !discord || !discord.sendMessage) return;
    const embed = baseEmbed({
      variant: 'neutral',
      title: '🏆 Haftanın Yetkilisi',
      description: 'Bu hafta minimum şartları sağlayan yetkili bulunamadı.',
    });
    await discord.sendMessage(channelId, { embeds: [embed] });
  }
}
