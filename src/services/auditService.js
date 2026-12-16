// Denetim günlüğü: yönetim aksiyonlarının kalıcı kaydı.
export class AuditService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  log({ guildId, type, actorId = null, targetId = null, details = null, now = Date.now() }) {
    this.db
      .prepare(
        `INSERT INTO audit_log (guild_id, type, actor_id, target_id, details, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(guildId, type, actorId, targetId, details ? JSON.stringify(details) : null, now);
  }

  // Filtreli ve sayfalı denetim kaydı listesi (en yeni önce).
  list({ guildId, type = null, userId = null, limit = 5, offset = 0 }) {
    const where = ['guild_id = ?'];
    const params = [guildId];
    if (type) {
      where.push('type = ?');
      params.push(type);
    }
    if (userId) {
      where.push('(actor_id = ? OR target_id = ?)');
      params.push(userId, userId);
    }
    const whereSql = where.join(' AND ');
    const total = this.db
      .prepare(`SELECT COUNT(*) AS count FROM audit_log WHERE ${whereSql}`)
      .get(...params).count;
    const rows = this.db
      .prepare(
        `SELECT * FROM audit_log WHERE ${whereSql}
         ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, limit, offset);
    return { rows, total };
  }
}
