import { hashString } from './questService.js';
import { daysBetween, dateKey } from '../core/time.js';

// Canlı yetkili paneli: durum verisini üretir, hash karşılaştırması ile yalnızca
// içerik değiştiğinde mesajı editler (API rate-limit dostu).
export class PanelService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
    this.renderer = null; // ui/panelRenderer tarafından enjekte edilir.
  }

  get guildId() {
    return this.config.guild.id;
  }

  _get(key) {
    const row = this.db
      .prepare('SELECT value FROM guild_settings WHERE guild_id = ? AND key = ?')
      .get(this.guildId, key);
    return row ? row.value : null;
  }

  _set(key, value) {
    this.db
      .prepare(
        `INSERT INTO guild_settings (guild_id, key, value, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(this.guildId, key, value, Date.now());
  }

  _staffIdsSync() {
    const discord = this.services.discord;
    if (!discord) return [];
    if (typeof discord.staffUserIdsSync === 'function') {
      return [...(discord.staffUserIdsSync() || [])];
    }
    if (discord.state?.staff) {
      return [...discord.state.staff];
    }
    if (typeof discord.staffUserIds === 'function') {
      const res = discord.staffUserIds();
      if (res && typeof res.then !== 'function') return [...res];
    }
    return [];
  }

  buildData(guildId, { page = 0, now = Date.now() } = {}) {
    const discord = this.services.discord;
    const tz = this.config.timezone;
    const staffIds = this._staffIdsSync();

    const voiceByUser = new Map();
    const voiceStates = (discord && discord.voiceStates ? discord.voiceStates() : []) || [];
    for (const st of voiceStates) voiceByUser.set(st.userId, st);

    const criticalDays = this.config.inactivity.criticalAfterDays || 7;
    const rows = [];
    for (const userId of staffIds) {
      const member = this.services.xp.getMember(guildId, userId);
      const onLeave = this.services.leave.isOnLeave(guildId, userId, now);
      const v = voiceByUser.get(userId);
      const inactiveDays =
        member && member.last_xp_at
          ? daysBetween(dateKey(member.last_xp_at, tz), dateKey(now, tz))
          : null;

      let status;
      if (onLeave) status = 'izinli';
      else if (v) status = v.deaf || v.selfDeaf ? 'sesde_sagir' : 'seste';
      else if (inactiveDays !== null && inactiveDays >= criticalDays)
        status = `pasif_${inactiveDays}`;
      else status = 'aktif';

      rows.push({ userId, status, points: (member && member.points) || 0 });
    }

    rows.sort((a, b) => b.points - a.points || (a.userId < b.userId ? -1 : 1));

    const counts = {
      staff: rows.length,
      voice: rows.filter((r) => r.status === 'seste' || r.status === 'sesde_sagir').length,
      leave: rows.filter((r) => r.status === 'izinli').length,
      passive: rows.filter((r) => r.status.startsWith('pasif')).length,
    };

    const event = this.services.event.getActive(now);

    const pageSize = this.config.panel.pageSize || 10;
    const totalPages = Math.max(1, Math.ceil(rows.length / pageSize) || 1);
    const safePage = Math.min(Math.max(0, page), totalPages - 1);
    const pageRows = rows.slice(safePage * pageSize, safePage * pageSize + pageSize);

    return {
      rows: pageRows,
      total: rows.length,
      page: safePage,
      totalPages,
      pageSize,
      counts,
      event,
      now,
      timezone: tz,
      presets: this.config.events.presets,
    };
  }

  computeSignature(data) {
    const payload = {
      rows: data.rows.map((r) => `${r.userId}:${r.status}:${r.points}`),
      total: data.total,
      page: data.page,
      totalPages: data.totalPages,
      counts: data.counts,
      event: data.event
        ? {
            id: data.event.id,
            multiplier: data.event.multiplier,
            endsAt: data.event.ends_at,
            label: data.event.label,
          }
        : null,
    };
    return hashString(JSON.stringify(payload)).toString(16);
  }

  render(guildId, opts) {
    if (!this.renderer) throw new Error('Panel renderer enjekte edilmedi.');
    const data = this.buildData(guildId, opts);
    const signature = this.computeSignature(data);
    const payload =
      typeof this.renderer === 'function' ? this.renderer(data) : this.renderer.render(data);
    return { payload, signature };
  }

  updateHash(signature) {
    this._set('panel.hash', signature);
  }

  // Panel mesajını oluşturur veya mevcut mesajı günceller.
  // panel.hash yalnızca gerçek bir edit veya yeni mesaj oluşturma
  // başarılı olduğunda güncellenir; aksi halde null döner.
  async createOrUpdate(guildId, channelId, now = Date.now()) {
    const discord = this.services.discord;
    const messageId = this._get('panel.message');
    const { payload, signature } = this.render(guildId, { page: 0, now });

    let updated = false;

    if (messageId && discord.editMessage) {
      const edited = await discord.editMessage(channelId, messageId, payload);
      if (edited != null) {
        // Gerçek mesaj editi: mesaj kaydedimi değişmedi.
        this._set('panel.channel', channelId);
        updated = true;
      }
    }

    if (!updated) {
      // Yeni mesaj oluştur (mevcut mesaj yoksa veya edit başarısızsa).
      if (await this._createPanelMessage(discord, channelId, payload)) {
        updated = true;
      }
    }

    if (!updated) return null;
    this._set('panel.hash', signature);
    return signature;
  }

  // Yeni bir panel mesajı gönderir; başarılıysa kanal/mesaj kaydeder ve pinler.
  async _createPanelMessage(discord, channelId, payload) {
    if (!discord || !discord.sendMessage) return null;
    const message = await discord.sendMessage(channelId, payload);
    if (!message) return null;
    this._set('panel.channel', channelId);
    this._set('panel.message', message.id);
    if (discord.pin) {
      try {
        await discord.pin(message);
      } catch {
        /* pin yetkisi yoksa panel yine çalışır */
      }
    }
    return message;
  }

  // Periyodik yenileme: yalnızca içerik/etkinlik değiştiyse edit atar.
  async refresh(guildId, now = Date.now()) {
    const discord = this.services.discord;
    const channelId = this._get('panel.channel');
    const messageId = this._get('panel.message');
    if (!channelId || !messageId) return { edited: false, reason: 'no_panel' };

    const { payload, signature } = this.render(guildId, { page: 0, now });
    const previous = this._get('panel.hash');
    if (previous === signature) {
      return { edited: false, reason: 'unchanged', signature };
    }
    if (discord.editMessage) {
      const edited = await discord.editMessage(channelId, messageId, payload);
      if (edited == null) {
        return { edited: false, reason: 'edit_failed', signature };
      }
    }
    this._set('panel.hash', signature);
    return { edited: true, signature };
  }
}
