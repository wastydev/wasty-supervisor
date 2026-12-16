import { CATEGORIES } from '../core/constants.js';
import { isEligibleSnapshot, computeVoiceAward } from './voiceLogic.js';

// Ses takibi: açık segmentler üzerinden heartbeat ile puan tahakkuku.
// Uygun olmayan aralıklar (AFK, sağırlaştırılmış, tek başına vb.) hiç sayılmaz.
export class VoiceService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  _openSegment(guildId, userId) {
    return this.db
      .prepare('SELECT * FROM voice_segments WHERE guild_id = ? AND user_id = ? AND closed = 0')
      .get(guildId, userId);
  }

  categoryMultiplier(categoryId) {
    const map = this.config.xp.voice.categoryMultipliers || {};
    return categoryId && map[categoryId] ? map[categoryId] : 1;
  }

  eventMultiplier(now) {
    const event = this.services.event;
    if (!event) return 1;
    return event.appliesToCategory('voice', now) ? event.getMultiplier(now) : 1;
  }

  effectiveMultiplier(channelId, categoryId, now) {
    return this.categoryMultiplier(categoryId) * this.eventMultiplier(now);
  }

  _rules(snapshot, companyCount) {
    const v = this.config.xp.voice;
    const afkChannelId = this.services.discord ? this.services.discord.afkChannelId() : null;
    return {
      afkChannelId,
      excludedChannelIds: v.excludedChannelIds || [],
      excludedCategoryIds: v.excludedCategoryIds || [],
      ignoreSelfDeaf: v.ignoreSelfDeaf,
      ignoreServerDeaf: v.ignoreServerDeaf,
      ignoreSelfMute: v.ignoreSelfMute,
      requireCompany: v.requireCompany,
      companyCount,
    };
  }

  _companyCount(userId, channelId) {
    if (!this.services.discord || !this.services.discord.channelMemberIds) return 1;
    const ids = this.services.discord.channelMemberIds(channelId) || [];
    return ids.filter((id) => id !== userId).length;
  }

  startSession(guildId, userId, channelId, categoryId, now = Date.now()) {
    // Üyenin members satırı yoksa oluştur (puan 0 başlar).
    this.services.xp.ensureMember(guildId, userId, now);
    const multiplier = this.effectiveMultiplier(channelId, categoryId, now);
    this.db
      .prepare(
        `INSERT INTO voice_segments
          (guild_id, user_id, channel_id, category_id, multiplier, started_at, last_tick_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(guildId, userId, channelId, categoryId || null, multiplier, now, now, now, now);
  }

  // Açık segment için geçen süreyi tahakkuk ettirir.
  flush(guildId, userId, snapshot, now = Date.now()) {
    const segment = this._openSegment(guildId, userId);
    if (!segment) return;

    const elapsedMs = now - segment.last_tick_at;
    if (elapsedMs <= 0) return;

    // Çarpan değiştiyse segmenti kapatıp yeniden başlat (süre eski çarpanda kalır).
    const currentMult = this.effectiveMultiplier(segment.channel_id, segment.category_id, now);
    if (Math.abs(currentMult - segment.multiplier) > 1e-9) {
      this._award(guildId, userId, segment, snapshot, now);
      this.db
        .prepare('UPDATE voice_segments SET closed = 1, updated_at = ? WHERE id = ?')
        .run(now, segment.id);
      this.startSession(guildId, userId, segment.channel_id, segment.category_id, now);
      return;
    }

    this._award(guildId, userId, segment, snapshot, now);
  }

  _award(guildId, userId, segment, snapshot, now) {
    const v = this.config.xp.voice;
    const companyCount = this._companyCount(userId, segment.channel_id);
    const rules = this._rules(snapshot, companyCount);
    const eligible = isEligibleSnapshot(snapshot, rules);

    const elapsedMs = now - segment.last_tick_at;
    let newEligibleSeconds = segment.eligible_seconds;
    if (eligible) {
      newEligibleSeconds = segment.eligible_seconds + elapsedMs / 1000;
    }

    const totalAward = computeVoiceAward(
      newEligibleSeconds,
      v.pointsPerMinute,
      segment.multiplier,
      v.minSessionSeconds,
    );
    const delta = totalAward - segment.awarded_points;

    if (delta > 0) {
      const secondsDelta = newEligibleSeconds - segment.awarded_seconds;
      this.services.xp.applyChange({
        guildId,
        userId,
        amount: delta,
        category: CATEGORIES.VOICE,
        reason: 'voice',
        refKey: `voice:${segment.id}:${totalAward}`,
        seconds: secondsDelta,
        now,
      });
      this.db
        .prepare(
          `UPDATE voice_segments
             SET eligible_seconds = ?, awarded_points = ?, awarded_seconds = ?, last_tick_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(newEligibleSeconds, totalAward, newEligibleSeconds, now, now, segment.id);
      this.services.activity?.handle(guildId, userId, now);
    } else {
      this.db
        .prepare(
          'UPDATE voice_segments SET eligible_seconds = ?, last_tick_at = ?, updated_at = ? WHERE id = ?',
        )
        .run(newEligibleSeconds, now, now, segment.id);
    }
  }

  // Ses durumu değişiminde: önce eski durumla tahakkuk, sonra segment yönetimi.
  onStateUpdate(guildId, userId, oldSnapshot, newSnapshot, now = Date.now()) {
    const hadChannel = !!(oldSnapshot && oldSnapshot.channelId);
    const hasChannel = !!(newSnapshot && newSnapshot.channelId);
    const sameChannel = hadChannel && hasChannel && oldSnapshot.channelId === newSnapshot.channelId;

    if (hadChannel) {
      this.flush(guildId, userId, oldSnapshot, now);
      if (!sameChannel) {
        this.db
          .prepare(
            'UPDATE voice_segments SET closed = 1, updated_at = ? WHERE guild_id = ? AND user_id = ? AND closed = 0',
          )
          .run(now, guildId, userId);
      }
    }

    if (hasChannel && !sameChannel) {
      const categoryId = newSnapshot.categoryId || null;
      this.startSession(guildId, userId, newSnapshot.channelId, categoryId, now);
    }
  }

  // Heartbeat: ses kanalındaki tüm açık segmentleri işler.
  tick(guildId, now = Date.now()) {
    if (!this.services.discord || !this.services.discord.voiceStates) return;
    const states = this.services.discord.voiceStates() || [];
    for (const st of states) {
      this.flush(guildId, st.userId, st, now);
    }
  }

  // Kapatma sırasında açık segmentleri doğrulamadan kapat (süre geriye dönük verilmez).
  closeStaleSegments(guildId, now = Date.now()) {
    this.db
      .prepare(
        'UPDATE voice_segments SET closed = 1, updated_at = ? WHERE guild_id = ? AND closed = 0',
      )
      .run(now, guildId);
  }
}
