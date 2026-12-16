const DAY_MS = 86400000;

// Veri saklama/temizlik: eski kapanmış ses segmentleri, işlenmiş staging
// satırları ve eski denetim kayıtları silinir. xp_ledger'a dokunulmaz.
export class RetentionService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  async run(guildId, now = Date.now()) {
    const cfg = this.config.retention;
    if (!cfg || !cfg.enabled) return null;

    const voiceCutoff = now - (cfg.voiceSegmentsDays || 0) * DAY_MS;
    const stagingCutoff = now - (cfg.processedRegistrationsDays || 0) * DAY_MS;
    const auditDays = cfg.auditLogDays || 0;
    const auditCutoff = now - auditDays * DAY_MS;

    const self = this;
    return this.db.transaction(() => {
      const voiceSegments =
        (cfg.voiceSegmentsDays || 0) > 0
          ? self.db
              .prepare(
                'DELETE FROM voice_segments WHERE guild_id = ? AND closed = 1 AND last_tick_at < ?',
              )
              .run(guildId, voiceCutoff).changes
          : 0;
      const externalRegistrations =
        (cfg.processedRegistrationsDays || 0) > 0
          ? self.db
              .prepare(
                'DELETE FROM external_registrations WHERE guild_id = ? AND processed = 1 AND created_at < ?',
              )
              .run(guildId, stagingCutoff).changes
          : 0;
      const auditLog =
        auditDays > 0
          ? self.db
              .prepare('DELETE FROM audit_log WHERE guild_id = ? AND created_at < ?')
              .run(guildId, auditCutoff).changes
          : 0;
      return { voiceSegments, externalRegistrations, auditLog };
    })();
  }
}
