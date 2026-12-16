import { ValidationError } from '../core/errors.js';
import { CATEGORIES } from '../core/constants.js';
import { weekStartMs, dateKey } from '../core/time.js';
import { baseEmbed, field } from '../ui/embeds.js';
import { makeProgressBar } from '../ui/progressBar.js';

const DAY_MS = 86400000;

const METRIC_LABELS = {
  points: 'Puan',
  voiceMinutes: 'Ses (dk)',
  messages: 'Mesaj',
  registrations: 'Kayıt',
  validInvites: 'Davet',
};

// Haftalık takım hedefi: tüm yetkililerin toplamı hedefe ulaşınca herkese ödül.
export class TeamGoalService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  _week(now) {
    const start = weekStartMs(now, this.config.timezone);
    return { start, end: start + 7 * DAY_MS, key: dateKey(start, this.config.timezone) };
  }

  _staffIds() {
    const discord = this.services.discord;
    if (!discord) return [];
    if (typeof discord.staffUserIds === 'function') {
      return Promise.resolve(discord.staffUserIds()).then((ids) => [...(ids || [])]);
    }
    if (typeof discord.staffUserIdsSync === 'function') {
      return Promise.resolve([...(discord.staffUserIdsSync() || [])]);
    }
    return Promise.resolve([]);
  }

  start({ metric, target, rewardPoints = 0, createdBy = null, now = Date.now() }) {
    if (!Object.prototype.hasOwnProperty.call(METRIC_LABELS, metric)) {
      throw new ValidationError('Geçersiz takım hedefi metriği.');
    }
    if (!Number.isInteger(target) || target <= 0) {
      throw new ValidationError("Hedef 0'dan büyük bir tam sayı olmalı.");
    }
    if (!Number.isFinite(rewardPoints) || rewardPoints < 0) {
      throw new ValidationError('Ödül puanı negatif olamaz.');
    }

    const { key } = this._week(now);
    const existing = this.db
      .prepare('SELECT 1 FROM team_goals WHERE guild_id = ? AND period_key = ?')
      .get(this.guildId, key);
    if (existing) throw new ValidationError('Bu hafta için zaten bir takım hedefi var.');

    const info = this.db
      .prepare(
        `INSERT INTO team_goals
           (guild_id, period_key, metric, target, reward_points, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(this.guildId, key, metric, target, Math.round(rewardPoints), createdBy, now);
    return this.db
      .prepare('SELECT * FROM team_goals WHERE id = ?')
      .get(Number(info.lastInsertRowid));
  }

  getActive(now = Date.now()) {
    const { key } = this._week(now);
    return (
      this.db
        .prepare('SELECT * FROM team_goals WHERE guild_id = ? AND period_key = ?')
        .get(this.guildId, key) || null
    );
  }

  _currentValue(metric, start, end) {
    switch (metric) {
      case 'points': {
        return this.db
          .prepare(
            `SELECT COALESCE(SUM(amount), 0) AS value FROM xp_ledger
              WHERE guild_id = ? AND category != ? AND created_at >= ? AND created_at < ?`,
          )
          .get(this.guildId, CATEGORIES.TEAM_GOAL, start, end).value;
      }
      case 'voiceMinutes': {
        const seconds = this.db
          .prepare(
            `SELECT COALESCE(SUM(seconds), 0) AS value FROM xp_ledger
              WHERE guild_id = ? AND category = ? AND created_at >= ? AND created_at < ?`,
          )
          .get(this.guildId, CATEGORIES.VOICE, start, end).value;
        return Math.round(seconds / 60);
      }
      case 'messages': {
        return this.db
          .prepare(
            `SELECT COUNT(*) AS value FROM xp_ledger
              WHERE guild_id = ? AND category = ? AND created_at >= ? AND created_at < ?`,
          )
          .get(this.guildId, CATEGORIES.MESSAGE, start, end).value;
      }
      case 'registrations': {
        return this.db
          .prepare(
            `SELECT COUNT(*) AS value FROM registrations
              WHERE guild_id = ? AND created_at >= ? AND created_at < ?`,
          )
          .get(this.guildId, start, end).value;
      }
      case 'validInvites': {
        return this.db
          .prepare(
            `SELECT COUNT(*) AS value FROM invite_joins
              WHERE guild_id = ? AND fake = 0 AND joined_at >= ? AND joined_at < ?`,
          )
          .get(this.guildId, start, end).value;
      }
      default:
        return 0;
    }
  }

  progress(now = Date.now()) {
    const goal = this.getActive(now);
    if (!goal) return null;
    const { start, end, key } = this._week(now);
    const current = this._currentValue(goal.metric, start, end);
    const percent = Math.min(100, Math.round((current / goal.target) * 100));
    return {
      goal,
      current,
      percent,
      done: goal.completed_at != null || current >= goal.target,
      weekKey: key,
      start,
      end,
    };
  }

  renderProgress(progress) {
    const { goal, current, percent, done, weekKey } = progress;
    const metricLabel = METRIC_LABELS[goal.metric] || goal.metric;
    return baseEmbed({
      variant: done ? 'success' : 'accent',
      title: '🎯 Takım Hedefi',
      description: makeProgressBar(current, goal.target, 10),
      fields: [
        field('🎯 Hedef', `${metricLabel} — **${current} / ${goal.target}**`),
        field('📈 İlerleme', `%${percent}`, true),
        field(
          '🎁 Ödül',
          goal.reward_points > 0 ? `+${goal.reward_points} puan / yetkili` : 'Yok',
          true,
        ),
      ],
      footer: `Hafta: ${weekKey}${done ? ' • Tamamlandı' : ''}`,
    });
  }

  async evaluate(now = Date.now()) {
    const goal = this.getActive(now);
    if (!goal || goal.completed_at) return { completed: false };

    const { start, end } = this._week(now);
    const current = this._currentValue(goal.metric, start, end);
    if (current < goal.target) return { completed: false, current };

    this.db.prepare('UPDATE team_goals SET completed_at = ? WHERE id = ?').run(now, goal.id);
    const staffIds = await this._staffIds();
    let awarded = 0;
    if (goal.reward_points > 0) {
      for (const userId of staffIds) {
        const result = this.services.xp.applyChange({
          guildId: this.guildId,
          userId,
          amount: goal.reward_points,
          category: CATEGORIES.TEAM_GOAL,
          reason: 'team_goal',
          refKey: `team_goal:${goal.period_key}:${userId}`,
          now,
        });
        if (result.applied) awarded += 1;
      }
    }

    await this._announce(goal, staffIds.length, awarded);
    return { completed: true, awarded, staffCount: staffIds.length };
  }

  async _announce(goal, staffCount, awarded) {
    const channelId = this.config.channels.digestLog || this.config.channels.weeklyLog;
    const discord = this.services.discord;
    if (!channelId || !discord?.sendMessage) return;

    const embed = baseEmbed({
      variant: 'success',
      title: '🎉 Takım Hedefi Tamamlandı',
      description: `**${METRIC_LABELS[goal.metric] || goal.metric}** hedefi **${goal.target}** tamamlandı!`,
      fields: [
        field('👥 Yetkili', String(staffCount), true),
        field('🎁 Ödül Alan', String(awarded), true),
        field(
          '💰 Ödül',
          goal.reward_points > 0 ? `+${goal.reward_points} puan / yetkili` : 'Yok',
          true,
        ),
      ],
      footer: `Hafta: ${goal.period_key}`,
    });
    await discord.sendMessage(channelId, { embeds: [embed] });
  }
}
