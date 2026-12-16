// discord.js client üzerine ince bir sarmalayıcı: servislerin Discord ile
// yalnızca bu arayüz üzerinden konuşmasını sağlar (test edilebilirlik).

export class DiscordAdapter {
  constructor(client, config, logger = null) {
    this.client = client;
    this.config = config;
    this.logger = logger;
    this._staffCache = { at: 0, set: null };
  }

  // Hata loglama: action, bağlam bilgisi (channelId/messageId) ve hata mesajı.
  _logError(action, err, context = {}) {
    const message = err && err.message ? err.message : String(err);
    const info = { action, ...context, error: message };
    const parts = [`${action} hatası`];
    if (context.channelId) parts.push(`channelId=${context.channelId}`);
    if (context.messageId) parts.push(`messageId=${context.messageId}`);
    parts.push(`error=${message}`);
    const detail = parts.join(' ');
    if (typeof this.logger?.warn === 'function') {
      this.logger.warn(detail, info);
    } else if (typeof this.logger?.error === 'function') {
      this.logger.error(detail, info);
    } else {
      console.warn(detail, info);
    }
  }

  guild() {
    return this.client.guilds.cache.get(this.config.guild.id);
  }

  rankRoleIds() {
    return this.config.roles.ranks.map((r) => r.id).filter(Boolean);
  }

  async _member(userId) {
    const guild = this.guild();
    if (!guild) return null;
    try {
      return (await guild.members.fetch(userId)) || null;
    } catch {
      return null;
    }
  }

  async _rolesOf(userId) {
    const member = await this._member(userId);
    return member ? [...member.roles.cache.keys()] : [];
  }

  async isStaffUserId(userId) {
    const set = await this.staffUserIds();
    return set.has(userId);
  }

  // Mevcut tüm yetkili üyelerin ID'leri (kısa süreli önbellek ile).
  async staffUserIds() {
    const TTL = 5 * 60 * 1000;
    if (this._staffCache.set && Date.now() - this._staffCache.at < TTL) {
      return this._staffCache.set;
    }
    const guild = this.guild();
    const rankIds = new Set(this.rankRoleIds());
    const out = new Set();
    if (guild && rankIds.size) {
      const members = await guild.members.fetch();
      for (const member of members.values()) {
        if (member.user.bot) continue;
        if (member.roles.cache.some((r) => rankIds.has(r.id))) out.add(member.id);
      }
    }
    this._staffCache = { at: Date.now(), set: out };
    return out;
  }

  // Senkron erişim: panel gibi senkron render eden servisler için önbellek/cache.
  staffUserIdsSync() {
    const TTL = 5 * 60 * 1000;
    if (this._staffCache.set && Date.now() - this._staffCache.at < TTL) {
      return this._staffCache.set;
    }
    const guild = this.guild();
    const rankIds = new Set(this.rankRoleIds());
    const out = new Set();
    if (guild && guild.members?.cache && rankIds.size) {
      for (const member of guild.members.cache.values()) {
        if (member.user?.bot) continue;
        const roles = member.roles?.cache;
        if (roles && [...roles.keys()].some((id) => rankIds.has(id))) out.add(member.id);
      }
    }
    return out;
  }

  isStaffUserIdSync(userId) {
    const TTL = 5 * 60 * 1000;
    if (this._staffCache.set && Date.now() - this._staffCache.at < TTL) {
      return this._staffCache.set.has(userId);
    }
    return this.staffUserIdsSync().has(userId);
  }

  invalidateStaffCache() {
    this._staffCache = { at: 0, set: null };
  }

  async addRole(userId, roleId) {
    const member = await this._member(userId);
    if (!member) return;
    if (!member.roles.cache.has(roleId)) await member.roles.add(roleId);
  }

  async removeRole(userId, roleId) {
    const member = await this._member(userId);
    if (!member) return;
    if (member.roles.cache.has(roleId)) await member.roles.remove(roleId);
  }

  async removeRoles(userId, roleIds) {
    const member = await this._member(userId);
    if (!member) return;
    const toRemove = roleIds.filter((id) => member.roles.cache.has(id));
    if (toRemove.length) await member.roles.remove(toRemove);
  }

  async sendMessage(channelId, payload) {
    const guild = this.guild();
    if (!guild) {
      this._logError('sendMessage', new Error('Guild bulunamadı'), { channelId });
      return null;
    }
    try {
      const channel = await guild.channels.fetch(channelId);
      if (!channel || !channel.send) {
        this._logError('sendMessage', new Error('Kanal bulunamadı veya gönderilemez'), {
          channelId,
        });
        return null;
      }
      return await channel.send(payload);
    } catch (err) {
      this._logError('sendMessage', err, { channelId });
      return null;
    }
  }

  async editMessage(channelId, messageId, payload) {
    const guild = this.guild();
    if (!guild) {
      this._logError('editMessage', new Error('Guild bulunamadı'), { channelId, messageId });
      return null;
    }
    try {
      const channel = await guild.channels.fetch(channelId);
      if (!channel || !channel.messages) {
        this._logError('editMessage', new Error('Mesaj bulunamadı veya erişilemez'), {
          channelId,
          messageId,
        });
        return null;
      }
      const message = await channel.messages.fetch(messageId);
      if (!message) {
        this._logError('editMessage', new Error('Mesaj bulunamadı'), { channelId, messageId });
        return null;
      }
      return await message.edit(payload);
    } catch (err) {
      this._logError('editMessage', err, { channelId, messageId });
      return null;
    }
  }

  async fetchInvites(guildId) {
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return [];
    const invites = await guild.invites.fetch();
    return [...invites.values()].map((inv) => ({
      code: inv.code,
      inviterId: inv.inviter ? inv.inviter.id : null,
      uses: inv.uses || 0,
    }));
  }

  async fetchAuditLog(guildId, type, lookbackSeconds = 10) {
    const guild = this.client.guilds.cache.get(guildId);
    if (!guild) return [];
    const log = await guild.fetchAuditLogs({ type, limit: 20 });
    const cutoff = Date.now() - lookbackSeconds * 1000;
    return [...log.entries.values()]
      .filter((e) => e.target && (!e.createdTimestamp || e.createdTimestamp >= cutoff))
      .map((e) => ({ targetId: e.target.id, executorId: e.executor ? e.executor.id : null }));
  }

  voiceStates() {
    const guild = this.guild();
    if (!guild) return [];
    const out = [];
    for (const [, state] of guild.voiceStates.cache) {
      if (!state.channel) continue;
      out.push({
        userId: state.id,
        channelId: state.channel.id,
        categoryId: state.channel.parentId || null,
        selfDeaf: !!state.selfDeaf,
        serverDeaf: !!state.serverDeaf,
        deaf: !!state.deaf,
        selfMute: !!state.selfMute,
      });
    }
    return out;
  }

  channelMemberIds(channelId) {
    const guild = this.guild();
    if (!guild) return [];
    const channel = guild.channels.cache.get(channelId);
    if (!channel || !channel.members) return [];
    const ids = [];
    for (const member of channel.members.values()) {
      if (!member.user.bot) ids.push(member.id);
    }
    return ids;
  }

  afkChannelId() {
    const guild = this.guild();
    return guild ? guild.afkChannelId : null;
  }

  async pin(message) {
    try {
      await message.pin();
    } catch {
      /* pin yetkisi yoksa sessizce geç */
    }
  }

  async dm(userId, content) {
    try {
      const user = await this.client.users.fetch(userId);
      await user.send(content);
    } catch {
      /* DM kapalıysa sessizce geç */
    }
  }

  isOwner(userId) {
    const guild = this.guild();
    return !!guild && guild.ownerId === userId;
  }

  async hasAnyRole(userId, roleIds) {
    if (!roleIds || !roleIds.length) return false;
    const roles = new Set(await this._rolesOf(userId));
    return roleIds.some((id) => roles.has(id));
  }

  async isAdmin(userId) {
    if (this.isOwner(userId)) return true;
    return this.hasAnyRole(userId, this.config.permissions.adminRoleIds);
  }

  async isManager(userId) {
    if (await this.isAdmin(userId)) return true;
    return this.hasAnyRole(userId, this.config.permissions.managerRoleIds);
  }
}
