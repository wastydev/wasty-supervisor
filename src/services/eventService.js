import { ValidationError } from '../core/errors.js';
import { zonedParts, dateKey, addDays, wallClockToUtc } from '../core/time.js';
import { baseEmbed, field } from '../ui/embeds.js';

const DAY_MS = 86400000;

// Etkinlik çarpanı (global XP çarpanı). Aynı anda yalnızca bir aktif etkinlik.
export class EventService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  getActive(now = Date.now()) {
    return (
      this.db
        .prepare(
          `SELECT * FROM xp_events
            WHERE guild_id = ? AND active = 1 AND starts_at <= ? AND ends_at > ?
            ORDER BY id DESC LIMIT 1`,
        )
        .get(this.guildId, now, now) || null
    );
  }

  getMultiplier(now = Date.now()) {
    const e = this.getActive(now);
    return e ? e.multiplier : 1;
  }

  appliesToCategory(category, now = Date.now()) {
    const e = this.getActive(now);
    if (!e) return false;
    return (this.config.events.appliesTo || []).includes(category);
  }

  startEvent({ label, multiplier, durationHours, createdBy, now = Date.now() }) {
    if (!Number.isFinite(multiplier) || multiplier < 1 || multiplier > 10) {
      throw new ValidationError('Çarpan 1 ile 10 arasında olmalıdır.');
    }
    if (!durationHours || durationHours <= 0) {
      throw new ValidationError('Geçersiz süre.');
    }
    this.db.transaction(() => {
      this.db
        .prepare('UPDATE xp_events SET active = 0 WHERE guild_id = ? AND active = 1')
        .run(this.guildId);
      this.db
        .prepare(
          `INSERT INTO xp_events
             (guild_id, label, multiplier, starts_at, ends_at, created_by, active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(
          this.guildId,
          label,
          multiplier,
          now,
          now + Math.round(durationHours * 3600000),
          createdBy,
          now,
        );
    })();
    return this.getActive(now);
  }

  stopEvent(now = Date.now()) {
    this.db
      .prepare('UPDATE xp_events SET active = 0 WHERE guild_id = ? AND active = 1 AND ends_at > ?')
      .run(this.guildId, now);
  }

  runTick(now = Date.now()) {
    this.db
      .prepare('UPDATE xp_events SET active = 0 WHERE guild_id = ? AND active = 1 AND ends_at <= ?')
      .run(this.guildId, now);
  }

  _occurrence(entry, now) {
    const tz = this.config.timezone;
    const p = zonedParts(now, tz);
    const todayKey = dateKey(now, tz);
    const localWeekday = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
    const diff = (localWeekday - entry.day + 7) % 7;
    const [y, m, d] = addDays(todayKey, -diff).split('-').map(Number);
    const start = wallClockToUtc(y, m, d, entry.hour, 0, 0, tz);
    const durationMs = Math.round(entry.durationHours * 3600000);
    const candidates = [
      { start, end: start + durationMs },
      { start: start - 7 * DAY_MS, end: start - 7 * DAY_MS + durationMs },
    ];
    return candidates.find((c) => now >= c.start && now < c.end) || null;
  }

  async runRecurring(now = Date.now()) {
    const entries = this.config.events?.recurring || [];
    let started = 0;
    for (const entry of entries) {
      const occurrence = this._occurrence(entry, now);
      if (!occurrence) continue;

      const sourceKey = `recurring:${entry.key}`;
      const exists = this.db
        .prepare('SELECT 1 FROM xp_events WHERE guild_id = ? AND created_by = ? AND starts_at = ?')
        .get(this.guildId, sourceKey, occurrence.start);
      if (exists) continue;
      // Aktif başka bir etkinlik varken ezme.
      if (this.getActive(now)) continue;

      this.db
        .prepare(
          `INSERT INTO xp_events
             (guild_id, label, multiplier, starts_at, ends_at, created_by, active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        )
        .run(
          this.guildId,
          entry.label || entry.key,
          entry.multiplier,
          occurrence.start,
          occurrence.end,
          sourceKey,
          now,
        );
      started += 1;

      const channelId = this.config.channels?.digestLog || this.config.channels?.weeklyLog;
      const discord = this.services.discord;
      if (channelId && discord?.sendMessage) {
        const embed = baseEmbed({
          variant: 'accent',
          title: '🎉 Etkinlik Başladı',
          description: `**${entry.label || entry.key}** etkinliği başladı! Çarpan: **${entry.multiplier}x**`,
          fields: [field('⏳ Bitiş', `<t:${Math.floor(occurrence.end / 1000)}:R>`, true)],
          footer: 'Tekrarlayan etkinlik',
        });
        await discord.sendMessage(channelId, { embeds: [embed] });
      }
    }
    return started;
  }
}
