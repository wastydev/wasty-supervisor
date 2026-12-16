import { CATEGORIES } from '../core/constants.js';

// İstatistik sorguları: kırılımlar, liderlik tablosu ve sayaçlar.
export class StatsService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  // Periyot içindeki kategori bazlı net puan kırılımı.
  breakdown(guildId, userId, start = 0, end = Number.MAX_SAFE_INTEGER) {
    const xp = this.services.xp;
    const voice = xp.categorySum(guildId, userId, CATEGORIES.VOICE, start, end);
    const message = xp.categorySum(guildId, userId, CATEGORIES.MESSAGE, start, end);
    const invite = xp.categorySum(guildId, userId, CATEGORIES.INVITE, start, end);
    const inviteReversal = xp.categorySum(guildId, userId, CATEGORIES.INVITE_REVERSAL, start, end);
    const register = xp.categorySum(guildId, userId, CATEGORIES.REGISTER, start, end);
    const quest = xp.categorySum(guildId, userId, CATEGORIES.QUEST, start, end);
    const streak = xp.categorySum(guildId, userId, CATEGORIES.STREAK, start, end);
    const achievement = xp.categorySum(guildId, userId, CATEGORIES.ACHIEVEMENT, start, end);
    const manualBonus = xp.categorySum(guildId, userId, CATEGORIES.MANUAL_BONUS, start, end);
    const manualPenalty = xp.categorySum(guildId, userId, CATEGORIES.MANUAL_PENALTY, start, end);

    const total = [
      voice,
      message,
      invite,
      inviteReversal,
      register,
      quest,
      streak,
      achievement,
      manualBonus,
      manualPenalty,
    ].reduce((a, b) => a + b, 0);

    return {
      voice,
      message,
      invite: invite + inviteReversal,
      register,
      quest,
      streak,
      achievement,
      manual: manualBonus + manualPenalty,
      total,
    };
  }

  // Periyot içindeki toplam uygun ses süresi (saniye).
  voiceSeconds(guildId, userId, start = 0, end = Number.MAX_SAFE_INTEGER) {
    const row = this.db
      .prepare(
        `SELECT COALESCE(SUM(seconds), 0) AS total
           FROM xp_ledger
          WHERE guild_id = ? AND user_id = ? AND category = ?
            AND created_at >= ? AND created_at < ?`,
      )
      .get(guildId, userId, CATEGORIES.VOICE, start, end);
    return row.total;
  }

  // Periyot içindeki sayılan mesaj adedi.
  messageCount(guildId, userId, start = 0, end = Number.MAX_SAFE_INTEGER) {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total
           FROM xp_ledger
          WHERE guild_id = ? AND user_id = ? AND category = ?
            AND created_at >= ? AND created_at < ?`,
      )
      .get(guildId, userId, CATEGORIES.MESSAGE, start, end);
    return row.total;
  }

  // Periyot içindeki kayıt adedi.
  registerCount(guildId, userId, start = 0, end = Number.MAX_SAFE_INTEGER) {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total
           FROM registrations
          WHERE guild_id = ? AND staff_id = ? AND created_at >= ? AND created_at < ?`,
      )
      .get(guildId, userId, start, end);
    return row.total;
  }

  // Davet sayaçları (tüm zamanlar; davet tablosu periyoda bölünmez).
  inviteCounts(guildId, userId) {
    const valid = this.db
      .prepare(
        `SELECT COUNT(*) AS total FROM invite_joins
          WHERE guild_id = ? AND inviter_id = ? AND fake = 0 AND left_at IS NULL`,
      )
      .get(guildId, userId).total;
    const fake = this.db
      .prepare(
        `SELECT COUNT(*) AS total FROM invite_joins WHERE guild_id = ? AND inviter_id = ? AND fake = 1`,
      )
      .get(guildId, userId).total;
    const left = this.db
      .prepare(
        `SELECT COUNT(*) AS total FROM invite_joins
          WHERE guild_id = ? AND inviter_id = ? AND fake = 0 AND left_at IS NOT NULL`,
      )
      .get(guildId, userId).total;

    return { valid, fake, left };
  }

  // Periyot içindeki geçerli davet sayısı (görev metrikleri için).
  validInvitesInPeriod(guildId, userId, start = 0, end = Number.MAX_SAFE_INTEGER) {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS total FROM invite_joins
          WHERE guild_id = ? AND inviter_id = ? AND fake = 0
            AND joined_at >= ? AND joined_at < ?`,
      )
      .get(guildId, userId, start, end);
    return row.total;
  }

  // Kategori -> (net) puan grubu sorgusu için kategori listesi.
  _categoriesFor(categoryValue) {
    switch (categoryValue) {
      case 'voice':
        return [CATEGORIES.VOICE];
      case 'message':
        return [CATEGORIES.MESSAGE];
      case 'invite':
        return [CATEGORIES.INVITE, CATEGORIES.INVITE_REVERSAL];
      case 'register':
        return [CATEGORIES.REGISTER];
      default:
        return null;
    }
  }

  // Liderlik tablosu. staffUserIds verilirse yalnızca o üyeler dahil edilir.
  // Filtre SQL içinde uygulanır; LIMIT/OFFSET sayfalama doğru kalır.
  getLeaderboard(
    guildId,
    categoryValue,
    { start = 0, end = Number.MAX_SAFE_INTEGER, limit = 10, offset = 0, staffUserIds = null } = {},
  ) {
    const staffIds = staffUserIds ? [...staffUserIds] : null;
    if (staffIds && staffIds.length === 0) return [];

    const categories = this._categoriesFor(categoryValue);
    const staffPlaceholders = staffIds ? staffIds.map(() => '?').join(', ') : '';
    const staffClause = staffIds ? ` AND user_id IN (${staffPlaceholders})` : '';

    if (!categories) {
      // Genel: üye toplam puanı.
      return this.db
        .prepare(
          `SELECT user_id, points AS total FROM members
            WHERE guild_id = ? AND points > 0${staffClause}
            ORDER BY points DESC, user_id ASC LIMIT ? OFFSET ?`,
        )
        .all(guildId, ...(staffIds || []), limit, offset);
    }

    const placeholders = categories.map(() => '?').join(', ');
    return this.db
      .prepare(
        `SELECT user_id, SUM(amount) AS total
           FROM xp_ledger
          WHERE guild_id = ? AND category IN (${placeholders})
            AND created_at >= ? AND created_at < ?${staffClause}
          GROUP BY user_id
          ORDER BY total DESC, user_id ASC LIMIT ? OFFSET ?`,
      )
      .all(guildId, ...categories, start, end, ...(staffIds || []), limit, offset);
  }

  // Kullanıcının kategori içindeki 1 tabanlı sırası (sıralamada yoksa null).
  getPosition(
    guildId,
    userId,
    categoryValue,
    { start = 0, end = Number.MAX_SAFE_INTEGER, staffUserIds = null } = {},
  ) {
    const all = this.getLeaderboard(guildId, categoryValue, {
      start,
      end,
      limit: 1_000_000,
      offset: 0,
      staffUserIds,
    });
    const idx = all.findIndex((r) => r.user_id === userId);
    return idx >= 0 ? idx + 1 : null;
  }
}
