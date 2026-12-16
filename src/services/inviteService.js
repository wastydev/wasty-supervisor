import { CATEGORIES } from '../core/constants.js';

const DAY_MS = 86400000;

// Davet takibi: açılışta cache, join/leave'de diff ile davetçi tespiti.
export class InviteService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
    this.cache = new Map(); // code -> { inviterId, uses }
  }

  get guildId() {
    return this.config.guild.id;
  }

  async cacheInvites(guildId = this.guildId) {
    const discord = this.services.discord;
    const invites = discord && discord.fetchInvites ? await discord.fetchInvites(guildId) : [];
    this.cache = new Map();
    for (const inv of invites) {
      this.cache.set(inv.code, { inviterId: inv.inviterId, uses: inv.uses });
    }
    return this.cache;
  }

  handleInviteCreate(invite) {
    if (!invite || !invite.code) return;
    this.cache.set(invite.code, { inviterId: invite.inviterId, uses: invite.uses || 0 });
  }

  handleInviteDelete(invite) {
    if (!invite || !invite.code) return;
    this.cache.delete(invite.code);
  }

  async handleMemberAdd(member) {
    if (!member || !member.guild || member.guild.id !== this.guildId) return;
    const now = Date.now();

    // Kilitli davet diff'i (aynı anda gelen üyelerde yarışı önler).
    await this.services.mutex.runExclusive(`invite:${this.guildId}`, async () => {
      const discord = this.services.discord;
      const invites =
        discord && discord.fetchInvites ? await discord.fetchInvites(this.guildId) : [];
      const fresh = new Map();
      for (const inv of invites) fresh.set(inv.code, { inviterId: inv.inviterId, uses: inv.uses });

      // Kullanım sayısı artan kodu bul (birden fazlaysa belirsiz).
      let matchedCode = null;
      let matchedCount = 0;
      for (const [code, inv] of fresh) {
        const old = this.cache.get(code);
        if (old && inv.uses > old.uses) {
          matchedCode = code;
          matchedCount += 1;
        }
      }
      const inviterId = matchedCount === 1 ? fresh.get(matchedCode).inviterId : null;
      this.cache = fresh;

      const fake = this._isFake(member, now);

      // İlk geçerli davet dışında ödül verilmez (yeniden katılım çiftçiliği önlenir).
      const priorValid = this.db
        .prepare(
          'SELECT 1 FROM invite_joins WHERE guild_id = ? AND member_id = ? AND fake = 0 LIMIT 1',
        )
        .get(this.guildId, member.id);
      const isStaff = inviterId ? await this.services.discord.isStaffUserId(inviterId) : false;
      if (inviterId && isStaff) {
        this.services.xp.ensureMember(this.guildId, inviterId, now);
      }
      const shouldAward =
        !fake && inviterId && isStaff && !(this.config.xp.invite.uniqueRewardOnce && priorValid);

      let awardedAmount;
      let appliedAmount = 0;
      if (shouldAward) {
        const mult = this.services.event.appliesToCategory('invite', now)
          ? this.services.event.getMultiplier(now)
          : 1;
        awardedAmount = Math.round(this.config.xp.invite.points * mult);
        const res = this.services.xp.applyChange({
          guildId: this.guildId,
          userId: inviterId,
          amount: awardedAmount,
          category: CATEGORIES.INVITE,
          reason: 'invite',
          refKey: `invite:${member.id}:${now}`,
          now,
        });
        appliedAmount = res?.applied ? awardedAmount : 0;
      }

      this.db
        .prepare(
          `INSERT INTO invite_joins
             (guild_id, member_id, inviter_id, code, fake, reward_awarded, awarded_amount, joined_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          this.guildId,
          member.id,
          inviterId,
          matchedCode,
          fake ? 1 : 0,
          appliedAmount > 0 ? 1 : 0,
          appliedAmount,
          now,
          now,
        );

      if (appliedAmount > 0 && inviterId) {
        await this.services.activity?.handle(this.guildId, inviterId, now);
      }
    });
  }

  async handleMemberRemove(member) {
    if (!member || !member.guild || member.guild.id !== this.guildId) return;
    if (!this.config.xp.invite.revokeOnLeave) return;
    const now = Date.now();

    await this.services.mutex.runExclusive(`invite:${this.guildId}`, () => {
      const join = this.db
        .prepare(
          `SELECT * FROM invite_joins
            WHERE guild_id = ? AND member_id = ? AND fake = 0 AND reward_awarded = 1
              AND reward_revoked = 0 AND left_at IS NULL
            ORDER BY id DESC LIMIT 1`,
        )
        .get(this.guildId, member.id);
      if (!join) return;

      this.services.xp.applyChange({
        guildId: this.guildId,
        userId: join.inviter_id,
        amount: -join.awarded_amount,
        category: CATEGORIES.INVITE_REVERSAL,
        reason: 'invite_reversal',
        refKey: `invite:revoke:${join.id}`,
        now,
      });

      this.db
        .prepare('UPDATE invite_joins SET left_at = ?, reward_revoked = 1 WHERE id = ?')
        .run(now, join.id);
    });
  }

  _isFake(member, now) {
    const createdAt = member.user ? member.user.createdTimestamp : 0;
    const days = this.config.xp.invite.fakeAccountDays || 7;
    return now - createdAt < days * DAY_MS;
  }
}
