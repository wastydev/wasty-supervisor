import { ValidationError } from '../core/errors.js';
import { dayStartMs, dateKey } from '../core/time.js';

const DAY_MS = 86400000;

// İzin (mazeret) modülü: talep -> onay -> otomatik rol yönetimi.
export class LeaveService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  request(guildId, userId, startAt, endAt, reason, now = Date.now()) {
    const cfg = this.config.leave;
    if (startAt < dayStartMs(now, this.config.timezone)) {
      throw new ValidationError('Başlangıç tarihi geçmişte olamaz.');
    }
    if (endAt <= startAt) {
      throw new ValidationError('Bitiş tarihi başlangıçtan sonra olmalıdır.');
    }
    const days = (endAt - startAt) / DAY_MS;
    if (!cfg.enabled) {
      throw new ValidationError('İzin modülü şu anda kapalı.');
    }
    if (days < cfg.minDays || days > cfg.maxDays) {
      throw new ValidationError(
        `İzin süresi ${cfg.minDays} ile ${cfg.maxDays} gün arasında olmalıdır.`,
      );
    }

    // Çakışan bekleyen/onaylı izin kontrolü.
    const overlap = this.db
      .prepare(
        `SELECT 1 FROM leave_requests
          WHERE guild_id = ? AND user_id = ? AND status IN ('pending','approved','active')
            AND start_at < ? AND end_at > ?
          LIMIT 1`,
      )
      .get(guildId, userId, endAt, startAt);
    if (overlap) {
      throw new ValidationError('Bu tarih aralığında zaten bekleyen veya onaylı bir izniniz var.');
    }

    const info = this.db
      .prepare(
        `INSERT INTO leave_requests
           (guild_id, user_id, start_at, end_at, reason, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)`,
      )
      .run(guildId, userId, startAt, endAt, reason || null, now, now);
    return this.get(guildId, Number(info.lastInsertRowid));
  }

  get(guildId, requestId) {
    return this.db
      .prepare('SELECT * FROM leave_requests WHERE guild_id = ? AND id = ?')
      .get(guildId, requestId);
  }

  listPending(guildId) {
    return this.db
      .prepare('SELECT * FROM leave_requests WHERE guild_id = ? AND status = ? ORDER BY id ASC')
      .all(guildId, 'pending');
  }

  isOnLeave(guildId, userId, now = Date.now()) {
    const row = this.db
      .prepare(
        `SELECT 1 FROM leave_requests
          WHERE guild_id = ? AND user_id = ? AND status IN ('approved','active')
            AND start_at <= ? AND end_at > ?
          LIMIT 1`,
      )
      .get(guildId, userId, now, now);
    return !!row;
  }

  async approve(guildId, requestId, approverId, now = Date.now()) {
    const req = this.get(guildId, requestId);
    if (!req) throw new ValidationError('İzin talebi bulunamadı.');
    if (req.status !== 'pending') throw new ValidationError('Bu talep zaten işlenmiş.');
    this.db
      .prepare(
        `UPDATE leave_requests SET status = 'approved', approver_id = ?, updated_at = ? WHERE id = ?`,
      )
      .run(approverId, now, requestId);
    return this.get(guildId, requestId);
  }

  async reject(guildId, requestId, approverId, now = Date.now()) {
    const req = this.get(guildId, requestId);
    if (!req) throw new ValidationError('İzin talebi bulunamadı.');
    if (req.status !== 'pending') throw new ValidationError('Bu talep zaten işlenmiş.');
    this.db
      .prepare(
        `UPDATE leave_requests SET status = 'rejected', approver_id = ?, updated_at = ? WHERE id = ?`,
      )
      .run(approverId, now, requestId);
    return this.get(guildId, requestId);
  }

  async cancel(guildId, requestId, userId, now = Date.now()) {
    const req = this.get(guildId, requestId);
    if (!req || req.user_id !== userId) throw new ValidationError('İzin talebi bulunamadı.');
    if (!['pending', 'approved', 'active'].includes(req.status)) {
      throw new ValidationError('Bu talep iptal edilemez.');
    }
    if (req.status === 'active') {
      await this._removeRole(guildId, userId);
    }
    this.db
      .prepare(
        'UPDATE leave_requests SET status = ?, role_applied = 0, updated_at = ? WHERE id = ?',
      )
      .run('cancelled', now, requestId);
    return this.get(guildId, requestId);
  }

  // Periyodik: izinleri aktifleştirir/sonlandırır ve rolleri yönetir.
  async runTick(guildId, now = Date.now()) {
    const roleId = this.config.roles.leaveRoleId;
    const toActivate = this.db
      .prepare(
        "SELECT * FROM leave_requests WHERE guild_id = ? AND status = 'approved' AND start_at <= ? AND end_at > ?",
      )
      .all(guildId, now, now);
    for (const req of toActivate) {
      if (roleId) await this._addRole(guildId, req.user_id, roleId);
      this.db
        .prepare(
          "UPDATE leave_requests SET status = 'active', role_applied = 1, updated_at = ? WHERE id = ?",
        )
        .run(now, req.id);
    }

    const toExpire = this.db
      .prepare(
        "SELECT * FROM leave_requests WHERE guild_id = ? AND status = 'active' AND end_at <= ?",
      )
      .all(guildId, now);
    for (const req of toExpire) {
      if (roleId) await this._removeRole(guildId, req.user_id);
      this.db
        .prepare(
          "UPDATE leave_requests SET status = 'expired', role_applied = 0, updated_at = ? WHERE id = ?",
        )
        .run(now, req.id);
    }
    return { activated: toActivate.length, expired: toExpire.length };
  }

  async _addRole(guildId, userId, roleId) {
    const discord = this.services.discord;
    if (discord && discord.addRole) await discord.addRole(userId, roleId);
  }

  async _removeRole(guildId, userId) {
    const roleId = this.config.roles.leaveRoleId;
    const discord = this.services.discord;
    if (discord && roleId && discord.removeRole) await discord.removeRole(userId, roleId);
  }

  // Kullanıcının mevcut izin kaydını döner (görüntüleme için).
  currentLeave(guildId, userId, _now = Date.now()) {
    return this.db
      .prepare(
        `SELECT * FROM leave_requests
          WHERE guild_id = ? AND user_id = ? AND status IN ('pending','approved','active')
          ORDER BY id DESC LIMIT 1`,
      )
      .get(guildId, userId);
  }

  _todayKey(now) {
    return dateKey(now, this.config.timezone);
  }
}
