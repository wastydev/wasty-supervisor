import { ValidationError } from '../core/errors.js';
import { dayStartMs, dateKey, zonedParts, wallClockToUtc } from '../core/time.js';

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

    // Yıllık kota kontrolü (0 = sınırsız).
    const quota = cfg.yearlyQuotaDays || 0;
    if (quota > 0) {
      const used = this._usedDaysInYear(guildId, userId, startAt);
      if (used + days > quota) {
        throw new ValidationError(
          `Yıllık izin kotanız yetersiz (kalan ${Math.max(0, quota - used)} gün).`,
        );
      }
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

  _yearRange(ts) {
    const year = zonedParts(ts, this.config.timezone).y;
    const tz = this.config.timezone;
    return {
      start: wallClockToUtc(year, 1, 1, 0, 0, 0, tz),
      end: wallClockToUtc(year + 1, 1, 1, 0, 0, 0, tz),
    };
  }

  _usedDaysInYear(guildId, userId, ts) {
    const { start, end } = this._yearRange(ts);
    const rows = this.db
      .prepare(
        `SELECT start_at, end_at FROM leave_requests
          WHERE guild_id = ? AND user_id = ? AND status IN ('pending','approved','active')
            AND start_at < ? AND end_at > ?`,
      )
      .all(guildId, userId, end, start);
    return rows.reduce(
      (sum, row) => sum + (Math.min(row.end_at, end) - Math.max(row.start_at, start)) / DAY_MS,
      0,
    );
  }

  quotaStatus(guildId, userId, now = Date.now()) {
    const quota = this.config.leave?.yearlyQuotaDays || 0;
    const used = this._usedDaysInYear(guildId, userId, now);
    return {
      quota,
      used,
      remaining: quota > 0 ? Math.max(0, quota - used) : null,
    };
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

    // Bitişten 24 saat önce tek seferlik hatırlatıcı DM.
    const reminderWindowEnd = now + 24 * 3600000;
    const toRemind = this.db
      .prepare(
        `SELECT * FROM leave_requests
          WHERE guild_id = ? AND status = 'active' AND reminder_sent_at IS NULL AND end_at <= ?`,
      )
      .all(guildId, reminderWindowEnd);
    let reminded = 0;
    for (const req of toRemind) {
      const prefs = this.services.preferences;
      const allowed = prefs ? prefs.shouldNotify(guildId, req.user_id, 'leave') : true;
      if (allowed && this.services.discord?.dm) {
        const endText = new Date(req.end_at).toLocaleDateString('tr-TR', {
          timeZone: this.config.timezone,
        });
        await this.services.discord.dm(req.user_id, `⏰ İzniniz yakında sona eriyor (${endText}).`);
      }
      this.db
        .prepare('UPDATE leave_requests SET reminder_sent_at = ? WHERE id = ?')
        .run(now, req.id);
      reminded += 1;
    }

    return { activated: toActivate.length, expired: toExpire.length, reminded };
  }

  listOpen(guildId, limit = 25) {
    return this.db
      .prepare(
        `SELECT * FROM leave_requests
          WHERE guild_id = ? AND status IN ('pending','approved','active')
          ORDER BY start_at ASC LIMIT ?`,
      )
      .all(guildId, limit);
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
