import { CATEGORIES } from '../core/constants.js';
import { baseEmbed, field } from '../ui/embeds.js';

// Başarım (rozet) sistemi: kilometre taşlarına ulaşanlara rol/rozet + bonus.
export class AchievementService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  _metrics(guildId, userId) {
    const stats = this.services.stats;
    const streak = this.services.quest.getStreak(guildId, userId);
    const validInvites = this.db
      .prepare(
        'SELECT COUNT(*) AS c FROM invite_joins WHERE guild_id = ? AND inviter_id = ? AND fake = 0',
      )
      .get(guildId, userId).c;
    return {
      voiceSeconds: stats.voiceSeconds(guildId, userId),
      messages: stats.messageCount(guildId, userId),
      validInvites,
      registrations: stats.registerCount(guildId, userId),
      points: (this.services.xp.getMember(guildId, userId) || {}).points || 0,
      bestStreak: streak.best || 0,
    };
  }

  async evaluate(guildId, userId, now = Date.now()) {
    const achievements = this.config.achievements || [];
    if (!achievements.length) return [];

    const metrics = this._metrics(guildId, userId);
    const unlocked = [];

    for (const ach of achievements) {
      const exists = this.db
        .prepare(
          'SELECT 1 FROM achievements_unlocked WHERE guild_id = ? AND user_id = ? AND achievement_key = ?',
        )
        .get(guildId, userId, ach.key);
      if (exists) continue;

      const value = metrics[ach.metric] ?? 0;
      if (value < ach.threshold) continue;

      this.db
        .prepare(
          'INSERT INTO achievements_unlocked (guild_id, user_id, achievement_key, created_at) VALUES (?, ?, ?, ?)',
        )
        .run(guildId, userId, ach.key, now);

      if (ach.roleId) {
        await this.services.discord.addRole(userId, ach.roleId);
      }
      if (ach.bonusPoints > 0) {
        this.services.xp.applyChange({
          guildId,
          userId,
          amount: ach.bonusPoints,
          category: CATEGORIES.ACHIEVEMENT,
          reason: 'achievement',
          refKey: `achievement:${ach.key}`,
          now,
        });
      }

      unlocked.push(ach);
      await this._announce(guildId, userId, ach);
    }

    return unlocked;
  }

  async _announce(guildId, userId, ach) {
    const channelId = this.config.channels.achievementLog;
    const discord = this.services.discord;
    if (!channelId || !discord || !discord.sendMessage) return;
    const embed = baseEmbed({
      variant: 'success',
      title: '🎖️ Başarım Kazanıldı',
      description: `<@${userId}> **${ach.label}** başarımını kazandı!`,
      fields: ach.description ? [field('📝 Açıklama', ach.description)] : [],
    });
    await discord.sendMessage(channelId, { embeds: [embed] });
  }
}
