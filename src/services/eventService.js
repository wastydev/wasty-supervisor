import { ValidationError } from '../core/errors.js';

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
    return this.db
      .prepare(
        `SELECT * FROM xp_events
          WHERE guild_id = ? AND active = 1 AND starts_at <= ? AND ends_at > ?
          ORDER BY id DESC LIMIT 1`,
      )
      .get(this.guildId, now, now);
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
}
