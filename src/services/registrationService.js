import { CATEGORIES } from '../core/constants.js';

// Kayıt takibi.
//  - logParser (VARSAYILAN, birincil): kayıt botunun log kanalındaki mesaj/embed'den
//    yetkili ve üye ID'lerini config regex desenleriyle çeker.
//  - audit (yedek): guildMemberUpdate üzerinden rol geçişini Audit Log ile eşleştirir.
//  - external: registrationBridge aracılığıyla harici botlara açıktır.
export class RegistrationService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  _text(message) {
    const parts = [message.content || ''];
    for (const embed of message.embeds || []) {
      if (embed.title) parts.push(embed.title);
      if (embed.description) parts.push(embed.description);
      if (embed.author && embed.author.name) parts.push(embed.author.name);
      if (embed.footer && embed.footer.text) parts.push(embed.footer.text);
      for (const field of embed.fields || []) {
        parts.push(field.name, field.value);
      }
    }
    return parts.join('\n');
  }

  // Kayıt log mesajından yetkili/üye ID'lerini çıkarır.
  parseLogMessage(message) {
    const parser = this.config.xp.register.logParser;
    const text = this._text(message);
    let staffId = this._extract(text, parser.staffIdPattern);
    let memberId = this._extract(text, parser.memberIdPattern);

    // Özel şablonlarda desen tutmazsa mesajdaki bahsedilen kullanıcılardan türet.
    if (!staffId || !memberId) {
      const mentions = [...text.matchAll(/<@!?(\d+)>/g)].map((m) => m[1]);
      const unique = [...new Set(mentions)];
      if (!staffId && unique.length >= 1) staffId = unique[0];
      if (!memberId) {
        memberId = unique.find((id) => id !== staffId) || null;
      }
    }

    if (!staffId || !memberId || staffId === memberId) return null;
    return { staffId, memberId };
  }

  _isStaffSync(userId) {
    const discord = this.services.discord;
    if (!discord) return false;
    if (typeof discord.isStaffUserIdSync === 'function') {
      return !!discord.isStaffUserIdSync(userId);
    }
    if (typeof discord.state?.staff?.has === 'function') {
      return discord.state.staff.has(userId);
    }
    const res = discord.isStaffUserId ? discord.isStaffUserId(userId) : false;
    return res && typeof res.then !== 'function' ? !!res : false;
  }

  _extract(text, pattern) {
    if (!pattern) return null;
    const re = new RegExp(pattern);
    const m = re.exec(text);
    return m && m[1] ? m[1] : null;
  }

  handleLogMessage(message) {
    if (!message || !message.guild || message.guild.id !== this.guildId) return;
    const reg = this.config.xp.register;
    const parser = reg.logParser;
    if (!parser.enabled) return;

    const channelId = parser.channelId || this.config.channels.registerLog;
    if (!channelId || !message.channel || message.channel.id !== channelId) return;
    if (parser.allowedBotId && message.author?.id !== parser.allowedBotId) return;

    const parsed = this.parseLogMessage(message);
    if (!parsed) return;

    return this.recordRegistration({
      staffId: parsed.staffId,
      memberId: parsed.memberId,
      source: 'log',
      externalId: message.id,
      now: Date.now(),
    });
  }

  async handleMemberUpdate(oldMember, newMember) {
    if (!newMember || !newMember.guild || newMember.guild.id !== this.guildId) return;
    const reg = this.config.xp.register;
    if (!reg.audit.enabled) return;
    if (!reg.unregisteredRoleId || !reg.memberRoleId) return;

    const oldRoles = oldMember && oldMember.roles ? oldMember.roles.cache : new Map();
    const newRoles = newMember.roles ? newMember.roles.cache : new Map();
    const hadUnregistered = oldRoles.has(reg.unregisteredRoleId);
    const hasUnregistered = newRoles.has(reg.unregisteredRoleId);
    const hadMember = oldRoles.has(reg.memberRoleId);
    const hasMember = newRoles.has(reg.memberRoleId);

    // Kayıtsız rol alındı + üye rolü verildi ise kayıt yapılmış demektir.
    if (!(hadUnregistered && !hasUnregistered && !hadMember && hasMember)) return;

    const executorId = await this._findExecutor(newMember.guild.id, newMember.id);
    if (!executorId || executorId === newMember.id) return;
    if (!(await this.services.discord.isStaffUserId(executorId))) return;

    return this.recordRegistration({
      staffId: executorId,
      memberId: newMember.id,
      source: 'audit',
      externalId: `audit:${newMember.id}:${Date.now()}`,
      now: Date.now(),
    });
  }

  async _findExecutor(guildId, targetId) {
    const discord = this.services.discord;
    if (!discord || !discord.fetchAuditLog) return null;
    const cfg = this.config.xp.register.audit;
    for (let i = 0; i < (cfg.retries || 1); i += 1) {
      const entries = await discord.fetchAuditLog(
        guildId,
        'MEMBER_ROLE_UPDATE',
        cfg.lookbackSeconds || 10,
      );
      for (const entry of entries) {
        if (entry.targetId === targetId && entry.executorId && entry.executorId !== targetId) {
          return entry.executorId;
        }
      }
      if (cfg.retryDelayMs) await new Promise((r) => setTimeout(r, cfg.retryDelayMs));
    }
    return null;
  }

  // Tüm kayıt kaynakları için tek giriş noktası.
  recordRegistration({ staffId, memberId, source, externalId, now = Date.now() }) {
    if (!staffId || !memberId || staffId === memberId)
      return { recorded: false, reason: 'invalid' };
    if (!source || !externalId) return { recorded: false, reason: 'invalid' };
    if (!this._isStaffSync(staffId)) {
      return { recorded: false, reason: 'not_staff' };
    }

    const existing = this.db
      .prepare('SELECT 1 FROM registrations WHERE guild_id = ? AND source = ? AND external_id = ?')
      .get(this.guildId, source, externalId);
    if (existing) return { recorded: false, reason: 'duplicate' };

    // Kayıt botu + audit aynı kaydı yakalayabilir; kısa pencere içinde çift sayımı önle.
    const window = (this.config.xp.register.logParser.dedupeWindowSeconds || 120) * 1000;
    const recent = this.db
      .prepare(
        `SELECT 1 FROM registrations
          WHERE guild_id = ? AND staff_id = ? AND member_id = ? AND created_at > ?
          LIMIT 1`,
      )
      .get(this.guildId, staffId, memberId, now - window);
    if (recent) return { recorded: false, reason: 'dedupe_window' };

    const mult = this.services.event.appliesToCategory('register', now)
      ? this.services.event.getMultiplier(now)
      : 1;
    const points = Math.round(this.config.xp.register.points * mult);

    if (points > 0) {
      this.services.xp.applyChange({
        guildId: this.guildId,
        userId: staffId,
        amount: points,
        category: CATEGORIES.REGISTER,
        reason: 'register',
        refKey: `register:${source}:${externalId}`,
        now,
      });
    }

    this.db
      .prepare(
        `INSERT INTO registrations
           (guild_id, staff_id, member_id, source, external_id, points, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(this.guildId, staffId, memberId, source, externalId, points, now);

    this.services.activity?.handle(this.guildId, staffId, now);
    return { recorded: true, points };
  }

  // Harici entegrasyon köprüsü (başka botlar/sistemler için).
  recordExternal({ staffId, memberId, externalId, now = Date.now() }) {
    if (!externalId) externalId = `ext:${staffId}:${memberId}:${now}`;
    return this.recordRegistration({ staffId, memberId, source: 'external', externalId, now });
  }
}
