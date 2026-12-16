import { weekStartMs, dateKey } from '../core/time.js';
import { baseEmbed, field } from '../ui/embeds.js';

const DAY_MS = 86400000;

// Haftalık denetim özeti: tamamlanan haftanın yükselenleri, terfileri ve
// hedef altı yetkilileri tek embed'de raporlar.
export class DigestService {
  constructor({ db, config, services }) {
    this.db = db;
    this.config = config;
    this.services = services;
  }

  get guildId() {
    return this.config.guild.id;
  }

  _range(now) {
    const end = weekStartMs(now, this.config.timezone);
    const start = end - 7 * DAY_MS;
    return { start, end, key: dateKey(start, this.config.timezone) };
  }

  async _staffIds() {
    const discord = this.services.discord;
    if (!discord) return [];
    if (typeof discord.staffUserIds === 'function') {
      return [...((await discord.staffUserIds()) || [])];
    }
    if (typeof discord.staffUserIdsSync === 'function') {
      return [...(discord.staffUserIdsSync() || [])];
    }
    return [];
  }

  async buildWeekly(guildId, now = Date.now()) {
    const { start, end, key } = this._range(now);
    const staffIds = await this._staffIds();
    const stats = this.services.stats;

    const rows = staffIds.map((userId) => ({
      userId,
      total: stats.breakdown(guildId, userId, start, end).total,
    }));
    const top = rows
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total || (a.userId < b.userId ? -1 : 1))
      .slice(0, 3);

    const pendingPromotions = this.db
      .prepare(
        "SELECT COUNT(*) AS count FROM promotions WHERE guild_id = ? AND status IN ('pending','pending_approval')",
      )
      .get(guildId).count;
    const appliedPromotions = this.db
      .prepare(
        "SELECT COUNT(*) AS count FROM promotions WHERE guild_id = ? AND status = 'applied' AND applied_at >= ? AND applied_at < ?",
      )
      .get(guildId, start, end).count;
    const questCompletions = this.db
      .prepare(
        'SELECT COUNT(*) AS count FROM quest_completions WHERE guild_id = ? AND created_at >= ? AND created_at < ?',
      )
      .get(guildId, start, end).count;

    const minWeekly = this.config.inactivity?.weeklyMinimumPoints || 0;
    const belowMinimum =
      minWeekly > 0
        ? rows
            .filter((r) => r.total < minWeekly)
            .sort((a, b) => a.total - b.total || (a.userId < b.userId ? -1 : 1))
        : [];

    return {
      weekKey: key,
      range: { start, end },
      staffCount: staffIds.length,
      top,
      pendingPromotions,
      appliedPromotions,
      questCompletions,
      belowMinimum,
    };
  }

  renderEmbed(data) {
    const medals = ['🥇', '🥈', '🥉'];
    const topLines =
      data.top.length > 0
        ? data.top
            .map((r, index) => `${medals[index] || '•'} <@${r.userId}> — **${r.total}** puan`)
            .join('\n')
        : 'Bu hafta puan kazanan olmadı.';
    const belowLines =
      data.belowMinimum.length > 0
        ? data.belowMinimum
            .slice(0, 8)
            .map((r) => `<@${r.userId}> — ${r.total} puan`)
            .join('\n')
        : 'Hedefin altında kalan yok.';

    return baseEmbed({
      variant: 'accent',
      title: '📊 Haftalık Denetim Özeti',
      description: `**${data.weekKey}** haftası • ${data.staffCount} yetkili`,
      fields: [
        field('🏆 En Çok Yükselenler', topLines),
        field(
          '📌 Terfiler',
          `Onay/bekleyen: **${data.pendingPromotions}** • Bu hafta uygulanan: **${data.appliedPromotions}**`,
          true,
        ),
        field('🎯 Görevler', `Tamamlanan: **${data.questCompletions}**`, true),
        field('⚠️ Haftalık Hedef Altı', belowLines),
      ],
      footer: `Hafta: ${data.weekKey}`,
    });
  }

  async run(guildId, now = Date.now()) {
    const data = await this.buildWeekly(guildId, now);
    const channelId = this.config.channels.digestLog || this.config.channels.weeklyLog;
    const discord = this.services.discord;
    if (channelId && discord?.sendMessage) {
      await discord.sendMessage(channelId, { embeds: [this.renderEmbed(data)] });
    }
    return data;
  }
}
