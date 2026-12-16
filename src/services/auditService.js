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
}
