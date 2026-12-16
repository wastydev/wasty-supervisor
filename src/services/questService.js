import { CATEGORIES } from '../core/constants.js';
import { dateKey, weekKey, periodRange, daysBetween } from '../core/time.js';

// FNV-1a hash -> 32 bit seed (deterministik görev ataması için).
export function hashString(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// Seed'li PRNG (mulberry32).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickTemplates(pool, count, seed) {
  const rng = mulberry32(seed);
  const arr = [...pool];
  // Fisher-Yates shuffle (deterministik).
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, Math.min(count, arr.length));
}

// Günlük/haftalık görevler, seri (streak) ve kalkan sistemi.
export class QuestService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  get enabled() {
    return !!this.config.quests.enabled;
  }

  assign(guildId, userId, period, periodKey) {
    const cfg = this.config.quests;
    const pool = cfg.templates[period] || [];
    const count = period === 'daily' ? cfg.dailyCount : cfg.weeklyCount;
    const seed = hashString(`${userId}:${periodKey}`);
    return pickTemplates(pool, count, seed);
  }

  _metrics(guildId, userId, start, end) {
    const stats = this.services.stats;
    return {
      voiceMinutes: stats.voiceSeconds(guildId, userId, start, end) / 60,
      messages: stats.messageCount(guildId, userId, start, end),
      validInvites: stats.validInvitesInPeriod(guildId, userId, start, end),
      registrations: stats.registerCount(guildId, userId, start, end),
      points: stats.breakdown(guildId, userId, start, end).total,
    };
  }

  progress(guildId, userId, period, periodKey, now = Date.now()) {
    const tz = this.config.timezone;
    const { start, end } = periodRange(period, now, tz);
    const metrics = this._metrics(guildId, userId, start, end);
    const assigned = this.assign(guildId, userId, period, periodKey);
    const completed = new Set(
      this.db
        .prepare(
          'SELECT template_key FROM quest_completions WHERE guild_id = ? AND user_id = ? AND period_key = ?',
        )
        .all(guildId, userId, periodKey)
        .map((r) => r.template_key),
    );

    const items = assigned.map((tpl) => {
      const value = metrics[tpl.metric] ?? 0;
      const done = value >= tpl.target;
      return { ...tpl, value, done: done || completed.has(tpl.key) };
    });
    const allDone = items.length > 0 && items.every((i) => i.done);
    return { period, periodKey, items, allDone, metrics };
  }

  // Aktivite sonrası görev tamamlamalarını değerlendirir (otomatik ödül).
  evaluate(guildId, userId, now = Date.now()) {
    if (!this.enabled) return { daily: null, weekly: null };

    const tz = this.config.timezone;
    const dailyKey = dateKey(now, tz);
    const weeklyKey = weekKey(now, tz);

    const daily = this._evaluatePeriod(guildId, userId, 'daily', dailyKey, now);
    const weekly = this._evaluatePeriod(guildId, userId, 'weekly', weeklyKey, now);

    // Tüm günlük görevler tamamlandıysa seriyi ilerlet.
    if (daily && daily.allDone) {
      this._updateStreak(guildId, userId, now);
    }

    return { daily, weekly };
  }

  _evaluatePeriod(guildId, userId, period, periodKey, now) {
    const assigned = this.assign(guildId, userId, period, periodKey);
    const tz = this.config.timezone;
    const { start, end } = periodRange(period, now, tz);
    const metrics = this._metrics(guildId, userId, start, end);

    let awarded = 0;
    for (const tpl of assigned) {
      const value = metrics[tpl.metric] ?? 0;
      if (value < tpl.target) continue;
      const exists = this.db
        .prepare(
          'SELECT 1 FROM quest_completions WHERE guild_id = ? AND user_id = ? AND period_key = ? AND template_key = ?',
        )
        .get(guildId, userId, periodKey, tpl.key);
      if (exists) continue;

      this.db
        .prepare(
          `INSERT OR IGNORE INTO quest_completions
             (guild_id, user_id, period, period_key, template_key, reward_points, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(guildId, userId, period, periodKey, tpl.key, tpl.rewardPoints || 0, now);

      const inserted = this.db
        .prepare(
          'SELECT 1 FROM quest_completions WHERE guild_id = ? AND user_id = ? AND period_key = ? AND template_key = ?',
        )
        .get(guildId, userId, periodKey, tpl.key);

      if (inserted && (tpl.rewardPoints || 0) > 0) {
        const r = this.services.xp.applyChange({
          guildId,
          userId,
          amount: tpl.rewardPoints,
          category: CATEGORIES.QUEST,
          reason: 'quest',
          refKey: `quest:${periodKey}:${tpl.key}`,
          now,
        });
        if (r.applied) awarded += tpl.rewardPoints;
      }
    }

    const completed = this.db
      .prepare(
        'SELECT template_key FROM quest_completions WHERE guild_id = ? AND user_id = ? AND period_key = ?',
      )
      .all(guildId, userId, periodKey)
      .map((r) => r.template_key);

    const allDone = assigned.length > 0 && assigned.every((tpl) => completed.includes(tpl.key));

    return { period, periodKey, allDone, awarded };
  }

  _updateStreak(guildId, userId, now) {
    const tz = this.config.timezone;
    const today = dateKey(now, tz);
    const cfg = this.config.quests.streak;

    let row = this.db
      .prepare('SELECT * FROM streaks WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId);

    if (!row) {
      this.db
        .prepare(
          'INSERT INTO streaks (guild_id, user_id, current, best, shields, updated_at) VALUES (?, ?, 0, 0, 0, ?)',
        )
        .run(guildId, userId, now);
      row = this.db
        .prepare('SELECT * FROM streaks WHERE guild_id = ? AND user_id = ?')
        .get(guildId, userId);
    }

    if (row.last_completed_date === today) return;

    let current = 1;
    let shields = row.shields || 0;
    if (row.last_completed_date) {
      const gap = daysBetween(row.last_completed_date, today);
      if (gap === 1) {
        current = (row.current || 0) + 1;
      } else if (gap > 1) {
        const missed = gap - 1;
        if (shields >= missed) {
          shields -= missed;
          current = (row.current || 0) + 1;
        } else {
          current = 1;
        }
      }
    }

    // Seri kilometre taşında kalkan kazan.
    if (cfg.shieldEvery && current > 0 && current % cfg.shieldEvery === 0) {
      shields = Math.min(cfg.maxShields || 2, shields + 1);
    }

    const best = Math.max(row.best || 0, current);

    this.db
      .prepare(
        'UPDATE streaks SET current = ?, best = ?, shields = ?, last_completed_date = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?',
      )
      .run(current, best, shields, today, now, guildId, userId);

    // Günlük tamamlama bonusu (seri bonusu).
    if (this.config.quests.dailyCompletionBonus > 0) {
      this.services.xp.applyChange({
        guildId,
        userId,
        amount: this.config.quests.dailyCompletionBonus,
        category: CATEGORIES.STREAK,
        reason: 'streak',
        refKey: `streak:${today}`,
        now,
      });
    }
  }

  getStreak(guildId, userId) {
    return (
      this.db
        .prepare('SELECT * FROM streaks WHERE guild_id = ? AND user_id = ?')
        .get(guildId, userId) || { current: 0, best: 0, shields: 0, last_completed_date: null }
    );
  }
}
