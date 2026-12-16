import { ACTIVITY_CATEGORIES } from '../core/constants.js';

// Puan defteri (ledger): tüm puan değişikliklerinin kaynağı.
// Her değişiklik benzersiz bir refKey ile tekilleştirilir; members.points bir
// önbellektir ve ledger'dan yeniden inşa edilebilir.
export class XpService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
    this.guildId = config.guild.id;
  }

  ensureMember(guildId, userId, now = Date.now()) {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO members (guild_id, user_id, points, rank_index, created_at, updated_at)
         VALUES (?, ?, 0, -1, ?, ?)`,
      )
      .run(guildId, userId, now, now);
    return this.db
      .prepare('SELECT * FROM members WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId);
  }

  getMember(guildId, userId) {
    return this.db
      .prepare('SELECT * FROM members WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId);
  }

  applyChange({
    guildId,
    userId,
    amount,
    category,
    reason = null,
    refKey,
    actorId = null,
    metadata = null,
    seconds = null,
    now = Date.now(),
  }) {
    const self = this;
    return this.db.transaction(() => {
      self.ensureMember(guildId, userId, now);

      const exists = self.db
        .prepare('SELECT 1 FROM xp_ledger WHERE guild_id = ? AND ref_key = ?')
        .get(guildId, refKey);
      if (exists) {
        return { applied: false, duplicate: true, amount: 0, points: null };
      }

      const member = self.getMember(guildId, userId);
      const newPoints = Math.max(0, member.points + amount);
      const appliedAmount = newPoints - member.points;

      if (appliedAmount !== 0) {
        self.db
          .prepare(
            `INSERT INTO xp_ledger
              (guild_id, user_id, amount, category, reason, ref_key, actor_id, created_at, seconds, metadata)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            guildId,
            userId,
            appliedAmount,
            category,
            reason,
            refKey,
            actorId,
            now,
            seconds,
            metadata ? JSON.stringify(metadata) : null,
          );
      }

      const isActivity = ACTIVITY_CATEGORIES.has(category);
      self.db
        .prepare(
          `UPDATE members
             SET points = ?, updated_at = ?,
                 last_xp_at = CASE WHEN ? > 0 AND ? = 1 THEN ? ELSE last_xp_at END,
                 staff_since = CASE WHEN staff_since IS NULL AND ? > 0 AND ? = 1 THEN ? ELSE staff_since END
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(
          newPoints,
          now,
          appliedAmount,
          isActivity ? 1 : 0,
          now,
          appliedAmount,
          isActivity ? 1 : 0,
          now,
          guildId,
          userId,
        );

      return {
        applied: appliedAmount !== 0,
        duplicate: false,
        amount: appliedAmount,
        points: newPoints,
      };
    })();
  }

  // Kullanıcının puan defteri hareketleri (sayfalı, isteğe bağlı kategori filtresi).
  ledgerHistory({ guildId, userId, category = null, page = 1, limit = 8 }) {
    const safeLimit = Math.max(1, limit);
    const where = ['guild_id = ?', 'user_id = ?'];
    const params = [guildId, userId];
    if (category) {
      where.push('category = ?');
      params.push(category);
    }
    const whereSql = where.join(' AND ');
    const total = this.db
      .prepare(`SELECT COUNT(*) AS count FROM xp_ledger WHERE ${whereSql}`)
      .get(...params).count;
    const pages = Math.max(1, Math.ceil(total / safeLimit));
    const safePage = Math.min(Math.max(1, page), pages);
    const rows = this.db
      .prepare(
        `SELECT * FROM xp_ledger WHERE ${whereSql}
         ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, safeLimit, (safePage - 1) * safeLimit);
    return { rows, total, pages, page: safePage };
  }

  // Önbellek puanları (members.points) ile ledger toplamı arasındaki farklar.
  verifyTotals(guildId) {
    const rows = this.db
      .prepare(
        `SELECT m.user_id, m.points AS cached, COALESCE(SUM(l.amount), 0) AS ledger
           FROM members m
           LEFT JOIN xp_ledger l ON l.guild_id = m.guild_id AND l.user_id = m.user_id
          WHERE m.guild_id = ?
          GROUP BY m.user_id`,
      )
      .all(guildId);
    return rows
      .filter((r) => r.cached !== r.ledger)
      .map((r) => ({
        userId: r.user_id,
        cached: r.cached,
        ledger: r.ledger,
        diff: r.cached - r.ledger,
      }));
  }

  // Ledger toplamından üye puanlarını yeniden inşa eder (bakım/test için).
  // guildId verilirse yalnızca o sunucuyu onarır.
  rebuildTotals(guildId = null) {
    const self = this;
    return this.db.transaction(() => {
      if (guildId) {
        self.db.prepare('UPDATE members SET points = 0 WHERE guild_id = ?').run(guildId);
        const rows = self.db
          .prepare(
            'SELECT user_id, SUM(amount) AS total FROM xp_ledger WHERE guild_id = ? GROUP BY user_id',
          )
          .all(guildId);
        const stmt = self.db.prepare(
          'UPDATE members SET points = ? WHERE guild_id = ? AND user_id = ?',
        );
        for (const r of rows) stmt.run(r.total, guildId, r.user_id);
        return rows.length;
      }

      self.db.prepare('UPDATE members SET points = 0').run();
      const rows = self.db
        .prepare(
          'SELECT guild_id, user_id, SUM(amount) AS total FROM xp_ledger GROUP BY guild_id, user_id',
        )
        .all();
      const stmt = self.db.prepare(
        'UPDATE members SET points = ? WHERE guild_id = ? AND user_id = ?',
      );
      for (const r of rows) {
        stmt.run(r.total, r.guild_id, r.user_id);
      }
      return rows.length;
    })();
  }

  // Belirli kategori ve zaman aralığındaki net puan toplamı.
  categorySum(guildId, userId, category, start = 0, end = Number.MAX_SAFE_INTEGER) {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total
           FROM xp_ledger
          WHERE guild_id = ? AND user_id = ? AND category = ? AND created_at >= ? AND created_at < ?`,
      )
      .get(guildId, userId, category, start, end);
    return row.total;
  }

  // Belirli kategoriler kümesindeki toplam (period bazlı).
  categoriesSum(guildId, userId, categories, start = 0, end = Number.MAX_SAFE_INTEGER) {
    if (!categories || categories.length === 0) return 0;
    const placeholders = categories.map(() => '?').join(', ');
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total
           FROM xp_ledger
          WHERE guild_id = ? AND user_id = ? AND category IN (${placeholders})
            AND created_at >= ? AND created_at < ?`,
      )
      .get(guildId, userId, ...categories, start, end);
    return row.total;
  }
}
