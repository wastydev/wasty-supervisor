import { ValidationError } from '../core/errors.js';
import { dateKey } from '../core/time.js';

// Sezon arşivi: mevcut sıralamanın anlık görüntüsünü kalıcı olarak saklar.
export class SeasonService {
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
      return [...((await discord.staffUserIds()) || [])];
    }
    if (typeof discord.staffUserIdsSync === 'function') {
      return [...(discord.staffUserIdsSync() || [])];
    }
    return [];
  }

  async close({ label, actorId = null, now = Date.now() } = {}) {
    const safeLabel = String(label || '').trim() || dateKey(now, this.config.timezone);
    const existing = this.db
      .prepare('SELECT 1 FROM seasons WHERE guild_id = ? AND label = ?')
      .get(this.guildId, safeLabel);
    if (existing) {
      throw new ValidationError(`"${safeLabel}" etiketli sezon zaten var.`);
    }

    const staffIds = await this._staffIds();
    const leaderboard = this.services.stats.getLeaderboard(this.guildId, 'genel', {
      staffUserIds: staffIds,
      limit: 1000,
    });

    const self = this;
    const seasonId = this.db.transaction(() => {
      const info = self.db
        .prepare(
          `INSERT INTO seasons (guild_id, label, period_key, closed_by, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(self.guildId, safeLabel, dateKey(now, self.config.timezone), actorId, now);
      const id = Number(info.lastInsertRowid);

      const insertEntry = self.db.prepare(
        `INSERT INTO leaderboard_archive
           (season_id, guild_id, user_id, rank, points, breakdown, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      );
      leaderboard.forEach((row, index) => {
        const bd = self.services.stats.breakdown(self.guildId, row.user_id);
        insertEntry.run(
          id,
          self.guildId,
          row.user_id,
          index + 1,
          row.total,
          JSON.stringify(bd),
          now,
        );
      });
      return id;
    })();

    return { season: this._getSeason(seasonId), rows: this._rows(seasonId) };
  }

  _getSeason(id) {
    return this.db.prepare('SELECT * FROM seasons WHERE id = ?').get(id);
  }

  _rows(seasonId, limit = 1000) {
    return this.db
      .prepare('SELECT * FROM leaderboard_archive WHERE season_id = ? ORDER BY rank ASC LIMIT ?')
      .all(seasonId, limit);
  }

  getByLabel(label) {
    const season = this.db
      .prepare('SELECT * FROM seasons WHERE guild_id = ? AND label = ?')
      .get(this.guildId, String(label || '').trim());
    if (!season) return null;
    return { season, rows: this._rows(season.id) };
  }

  getById(id) {
    const season = this._getSeason(id);
    if (!season) return null;
    return { season, rows: this._rows(id) };
  }

  latest() {
    const season = this.db
      .prepare('SELECT * FROM seasons WHERE guild_id = ? ORDER BY id DESC LIMIT 1')
      .get(this.guildId);
    if (!season) return null;
    return { season, rows: this._rows(season.id) };
  }

  list(limit = 10) {
    return this.db
      .prepare('SELECT * FROM seasons WHERE guild_id = ? ORDER BY id DESC LIMIT ?')
      .all(this.guildId, Math.max(1, limit));
  }
}
