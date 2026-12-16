import { CATEGORIES } from '../core/constants.js';

// Mesaj takibi: bot/kanal/kategori hariç, cooldown ve min uzunluk filtreli.
export class MessageService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
    this.cooldowns = new Map();
  }

  get guildId() {
    return this.config.guild.id;
  }

  _isStaff(userId) {
    const discord = this.services.discord;
    if (!discord) return false;
    if (typeof discord.isStaffUserIdSync === 'function') {
      return !!discord.isStaffUserIdSync(userId);
    }
    // Eski/özel adapterlar için: Promise dönen metodu asla "truthy" sayma.
    if (typeof discord.state?.staff?.has === 'function') {
      return discord.state.staff.has(userId);
    }
    const res = discord.isStaffUserId ? discord.isStaffUserId(userId) : false;
    return res && typeof res.then !== 'function' ? !!res : false;
  }

  handleMessage(message) {
    if (!message || !message.guild || !message.author || message.author.bot) return false;
    if (message.guild.id !== this.guildId) return false;

    if (!this._isStaff(message.author.id)) return false;

    const cfg = this.config.xp.message;
    if (!message.channel) return false;
    if (cfg.excludedChannelIds.includes(message.channel.id)) return false;
    if (message.channel.parentId && cfg.excludedCategoryIds.includes(message.channel.parentId)) {
      return false;
    }
    if ((message.content || '').length < cfg.minLength) return false;

    const now = Date.now();
    const key = `${this.guildId}:${message.author.id}`;
    const last = this.cooldowns.get(key) || 0;
    if (now - last < cfg.cooldownSeconds * 1000) return false;
    this.cooldowns.set(key, now);

    const mult = this._eventMultiplier(now);
    const amount = Math.round(cfg.points * mult);
    if (amount <= 0) return false;

    const res = this.services.xp.applyChange({
      guildId: this.guildId,
      userId: message.author.id,
      amount,
      category: CATEGORIES.MESSAGE,
      reason: 'message',
      refKey: `message:${message.id || `${message.author.id}:${now}`}`,
      now,
    });
    if (res && res.applied) {
      this.services.activity?.handle(this.guildId, message.author.id, now);
    }
    return !!(res && res.applied);
  }

  _eventMultiplier(now) {
    const event = this.services.event;
    if (!event) return 1;
    return event.appliesToCategory('message', now) ? event.getMultiplier(now) : 1;
  }
}
