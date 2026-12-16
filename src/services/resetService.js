// Veri sıfırlama: tek kullanıcı veya tüm sunucu.
export class ResetService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  _achievementRoleIds() {
    return (this.config.achievements || []).map((a) => a.roleId).filter(Boolean);
  }

  _extraRolesToRemove() {
    const ids = [];
    if (this.config.roles.leaveRoleId) ids.push(this.config.roles.leaveRoleId);
    if (this.config.roles.weeklyStaffRoleId) ids.push(this.config.roles.weeklyStaffRoleId);
    return ids.concat(this._achievementRoleIds());
  }

  async resetUser(guildId, userId, actorId, now = Date.now()) {
    const member = this.services.xp.getMember(guildId, userId);
    if (!member) return { reset: false, reason: 'not_found' };

    const wasStaff = member.rank_index >= 0;

    this.db.transaction(() => {
      this._deleteUserRows(guildId, userId);
      this.db
        .prepare(
          `UPDATE members SET points = 0, rank_index = -1, last_xp_at = NULL,
             promotion_hold_until = NULL, staff_since = NULL, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(now, guildId, userId);
    })();

    const discord = this.services.discord;
    const rolesToRemove = this._extraRolesToRemove();
    if (rolesToRemove.length && discord.removeRoles) {
      await discord.removeRoles(userId, rolesToRemove);
    }

    if (this.config.reset.syncRoles && wasStaff) {
      const ranks = this.services.rank.getRanks();
      if (ranks.length) await this.services.rank.forceRank(guildId, userId, 0, { now });
    }

    this.services.audit.log({
      guildId,
      type: 'reset_user',
      actorId,
      targetId: userId,
      details: { now },
    });
    return { reset: true };
  }

  async resetGuild(guildId, actorId, now = Date.now()) {
    const staffIds = this.db
      .prepare('SELECT user_id FROM members WHERE guild_id = ? AND rank_index >= 0')
      .all(guildId)
      .map((r) => r.user_id);

    const activeLeaveUsers = this.db
      .prepare("SELECT user_id FROM leave_requests WHERE guild_id = ? AND status = 'active'")
      .all(guildId)
      .map((r) => r.user_id);

    this.db.transaction(() => {
      const tables = [
        'xp_ledger',
        'voice_segments',
        'invite_joins',
        'registrations',
        'promotions',
        'quest_completions',
        'streaks',
        'leave_requests',
        'achievements_unlocked',
        'weekly_winners',
        'radar_actions',
        'xp_events',
        'audit_log',
      ];
      for (const t of tables) {
        this.db.prepare(`DELETE FROM ${t} WHERE guild_id = ?`).run(guildId);
      }
      this.db
        .prepare(
          `UPDATE members SET points = 0, rank_index = -1, last_xp_at = NULL,
             promotion_hold_until = NULL, staff_since = NULL, updated_at = ? WHERE guild_id = ?`,
        )
        .run(now, guildId);
    })();

    const discord = this.services.discord;
    const leaveRole = this.config.roles.leaveRoleId;
    if (leaveRole && discord.removeRole) {
      for (const userId of activeLeaveUsers) {
        await discord.removeRole(userId, leaveRole);
      }
    }

    if (this.config.reset.syncRoles) {
      const ranks = this.services.rank.getRanks();
      if (ranks.length) {
        for (const userId of staffIds) {
          await this.services.rank.forceRank(guildId, userId, 0, { now });
        }
      }
    }

    this.services.audit.log({
      guildId,
      type: 'reset_guild',
      actorId,
      targetId: null,
      details: { now, staffCount: staffIds.length },
    });
    return { reset: true, staffCount: staffIds.length };
  }

  _deleteUserRows(guildId, userId) {
    this.db
      .prepare('DELETE FROM xp_ledger WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    this.db
      .prepare('DELETE FROM voice_segments WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    this.db
      .prepare('DELETE FROM invite_joins WHERE guild_id = ? AND (member_id = ? OR inviter_id = ?)')
      .run(guildId, userId, userId);
    this.db
      .prepare('DELETE FROM registrations WHERE guild_id = ? AND (staff_id = ? OR member_id = ?)')
      .run(guildId, userId, userId);
    this.db
      .prepare('DELETE FROM promotions WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    this.db
      .prepare('DELETE FROM quest_completions WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    this.db.prepare('DELETE FROM streaks WHERE guild_id = ? AND user_id = ?').run(guildId, userId);
    this.db
      .prepare('DELETE FROM leave_requests WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    this.db
      .prepare('DELETE FROM achievements_unlocked WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    this.db
      .prepare('DELETE FROM weekly_winners WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    this.db
      .prepare('DELETE FROM radar_actions WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
  }
}
