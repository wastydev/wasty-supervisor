// Üye bildirim tercihleri: DM/hatırlatıcı opt-out.
export class PreferenceService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get(guildId, userId) {
    const row = this.db
      .prepare('SELECT * FROM member_preferences WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId);
    if (!row) return { inactivityDm: true, leaveReminders: true };
    return {
      inactivityDm: !!row.inactivity_dm,
      leaveReminders: !!row.leave_reminders,
    };
  }

  set(guildId, userId, patch = {}, now = Date.now()) {
    const current = this.get(guildId, userId);
    const next = {
      inactivityDm:
        patch.inactivityDm !== undefined ? Boolean(patch.inactivityDm) : current.inactivityDm,
      leaveReminders:
        patch.leaveReminders !== undefined ? Boolean(patch.leaveReminders) : current.leaveReminders,
    };
    this.db
      .prepare(
        `INSERT INTO member_preferences
           (guild_id, user_id, inactivity_dm, leave_reminders, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, user_id) DO UPDATE SET
           inactivity_dm = excluded.inactivity_dm,
           leave_reminders = excluded.leave_reminders,
           updated_at = excluded.updated_at`,
      )
      .run(guildId, userId, next.inactivityDm ? 1 : 0, next.leaveReminders ? 1 : 0, now);
    return next;
  }

  shouldNotify(guildId, userId, key) {
    const prefs = this.get(guildId, userId);
    if (key === 'inactivity') return prefs.inactivityDm;
    if (key === 'leave') return prefs.leaveReminders;
    return true;
  }
}
