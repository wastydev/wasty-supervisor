import { periodRange, dateKey, weekKey } from '../core/time.js';
import { LEADERBOARD_CATEGORIES, PERIODS } from '../core/constants.js';
import { makeProgressBar } from './progressBar.js';
import { button, row, SECONDARY, PRIMARY } from './components.js';
import { baseEmbed, field } from './embeds.js';

const CATEGORY_LABEL = Object.fromEntries(LEADERBOARD_CATEGORIES.map((c) => [c.value, c.label]));
const PERIOD_LABEL = { daily: 'Günlük', weekly: 'Haftalık', all: 'Tüm Zamanlar' };

function _fmtPeriod(period) {
  return PERIOD_LABEL[period] || 'Tüm Zamanlar';
}

// /stat görünümü.
export async function renderStat(ctx, target, period = PERIODS.ALL) {
  const { services, config } = ctx;
  const guildId = config.guild.id;
  const userId = target.id;
  const tz = config.timezone;
  const now = Date.now();
  const safePeriod = [PERIODS.DAILY, PERIODS.WEEKLY, PERIODS.ALL].includes(period)
    ? period
    : PERIODS.ALL;
  const { start, end } = periodRange(safePeriod, now, tz);

  const member = services.xp.getMember(guildId, userId) || { points: 0, rank_index: -1 };
  const total = member.points;

  const ranks = services.rank.getRanks();
  const pointsRankIdx = services.rank.targetRankIndex(total);
  const currentIdx = member.rank_index >= 0 ? member.rank_index : pointsRankIdx;
  const currentRank = services.rank.rankByIndex(currentIdx);

  const bd = services.stats.breakdown(guildId, userId, start, end);
  const voiceMin = Math.round(services.stats.voiceSeconds(guildId, userId, start, end) / 60);
  const msgCount = services.stats.messageCount(guildId, userId, start, end);
  const regCount = services.stats.registerCount(guildId, userId, start, end);
  const invite = services.stats.inviteCounts(guildId, userId);

  let avatarUrl;
  try {
    avatarUrl = typeof target.displayAvatarURL === 'function' ? target.displayAvatarURL() : null;
  } catch {
    avatarUrl = null;
  }
  const author = { name: target.displayName || target.username || 'Yetkili' };
  if (avatarUrl) author.iconURL = avatarUrl;

  const fields = [
    field('💰 Toplam Puan', `**${total}**`, true),
    field('🎖️ Yetki Kademesi', currentRank ? currentRank.label : '—', true),
  ];

  if (currentRank) {
    const nextIdx = currentIdx + 1;
    if (nextIdx < ranks.length) {
      const nextRank = ranks[nextIdx];
      const from = Math.max(0, currentRank.minPoints);
      const span = Math.max(1, nextRank.minPoints - from);
      const progress = Math.max(0, total - from);
      const remaining = Math.max(0, nextRank.minPoints - total);
      const bar = makeProgressBar(progress, span, 10);
      fields.push(
        field(
          `⏭️ Sonraki Kademe: ${nextRank.label}`,
          `${bar}\nKalan: **${remaining}** puan (${from} → ${nextRank.minPoints})`,
        ),
      );
    } else {
      fields.push(field('🏆 Kademe', 'En yüksek kademedesiniz!', true));
    }
  }

  fields.push(
    field(
      '📈 Kırılım',
      `🎙️ **Ses:** ${voiceMin} dk — ${bd.voice} puan\n` +
        `💬 **Mesaj:** ${msgCount} adet — ${bd.message} puan\n` +
        `✉️ **Davet:** ${invite.valid} geçerli / ${invite.fake} sahte / ${invite.left} ayrılan — ${bd.invite} puan\n` +
        `📝 **Kayıt:** ${regCount} adet — ${bd.register} puan\n` +
        `🎯 **Görev:** ${bd.quest} puan\n` +
        `🔥 **Seri:** ${bd.streak} puan\n` +
        `🎖️ **Başarım:** ${bd.achievement} puan\n` +
        `⚙️ **Manuel:** ${bd.manual} puan`,
    ),
  );

  const embed = baseEmbed({
    variant: 'primary',
    title: '📊 Yetkili İstatistikleri',
    author,
    thumbnail: avatarUrl || undefined,
    fields,
    footer: `Periyot: ${_fmtPeriod(safePeriod)}`,
    timestamp: now,
  });

  const components = [
    row(
      button(
        `stat:filter:daily:${userId}`,
        'Günlük',
        safePeriod === PERIODS.DAILY ? PRIMARY : SECONDARY,
      ),
      button(
        `stat:filter:weekly:${userId}`,
        'Haftalık',
        safePeriod === PERIODS.WEEKLY ? PRIMARY : SECONDARY,
      ),
      button(
        `stat:filter:all:${userId}`,
        'Tüm Zamanlar',
        safePeriod === PERIODS.ALL ? PRIMARY : SECONDARY,
      ),
    ),
  ];

  return { embeds: [embed], components };
}

// /top görünümü.
export async function renderTop(ctx, category, period, page = 0, viewerId = null) {
  const { services, config } = ctx;
  const guildId = config.guild.id;
  const now = Date.now();
  const tz = config.timezone;
  const safeCategory = CATEGORY_LABEL[category] ? category : 'genel';
  const safePeriod = [PERIODS.DAILY, PERIODS.WEEKLY, PERIODS.ALL].includes(period)
    ? period
    : PERIODS.ALL;
  const requestedPage = Math.max(0, Number.isFinite(Number(page)) ? Math.floor(Number(page)) : 0);
  const { start, end } =
    safePeriod === PERIODS.ALL
      ? { start: 0, end: Number.MAX_SAFE_INTEGER }
      : periodRange(safePeriod, now, tz);

  let staffUserIds = null;
  try {
    if (typeof services.discord.staffUserIds === 'function') {
      staffUserIds = await services.discord.staffUserIds();
    } else if (typeof services.discord.staffUserIdsSync === 'function') {
      staffUserIds = services.discord.staffUserIdsSync();
    }
  } catch {
    staffUserIds = null;
  }

  const limit = 10;
  const fetchRows = (targetPage) =>
    services.stats.getLeaderboard(guildId, safeCategory, {
      start,
      end,
      limit,
      offset: targetPage * limit,
      staffUserIds,
    });

  // Aralık dışı sayfa (silinmiş kayıt, eski buton vb.) ilk sayfaya döner.
  let safePage = requestedPage;
  let rows = fetchRows(safePage);
  if (rows.length === 0 && safePage > 0) {
    safePage = 0;
    rows = fetchRows(0);
  }

  const opponentId = viewerId || ctx.user?.id || null;
  const ownRank = opponentId
    ? services.stats.getPosition(guildId, opponentId, safeCategory, { start, end, staffUserIds })
    : null;

  const catLabel = CATEGORY_LABEL[safeCategory] || 'Genel';
  const lines = rows.map((r, i) => {
    const rank = safePage * limit + i + 1;
    const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `${rank}.`;
    return `${medal} <@${r.user_id}> — **${r.total}** puan`;
  });

  const embed = baseEmbed({
    variant: 'primary',
    title: `🏆 En İyi 10 — ${catLabel}`,
    description: lines.length ? lines.join('\n') : 'Henüz veri yok.',
    footer: ownRank
      ? `Senin sıran: #${ownRank} • Sayfa ${safePage + 1} • Periyot: ${_fmtPeriod(safePeriod)}`
      : `Sayfa ${safePage + 1} • Periyot: ${_fmtPeriod(safePeriod)}`,
    timestamp: now,
  });

  const components = [
    row(
      button(
        `top:page:${safeCategory}:${safePeriod}:${Math.max(0, safePage - 1)}`,
        '◀ Önceki',
        SECONDARY,
        {
          disabled: safePage <= 0,
        },
      ),
      button(`top:page:${safeCategory}:${safePeriod}:${safePage + 1}`, 'Sonraki ▶', SECONDARY, {
        disabled: rows.length < limit,
      }),
    ),
  ];

  return { embeds: [embed], components };
}

// /gorev görünümü.
export function renderGorev(ctx, userId, now = Date.now()) {
  const { services, config } = ctx;
  const guildId = config.guild.id;
  const tz = config.timezone;

  const dailyKey = dateKey(now, tz);
  const weeklyKey = weekKey(now, tz);
  const daily = services.quest.progress(guildId, userId, 'daily', dailyKey, now);
  const weekly = services.quest.progress(guildId, userId, 'weekly', weeklyKey, now);
  const streak = services.quest.getStreak(guildId, userId);

  const formatItems = (items) =>
    items
      .map((t) => {
        const bar = makeProgressBar(Math.min(t.value, t.target), t.target, 8);
        return `${t.done ? '✅' : '⬜'} **${t.label}**\n${bar} ${Math.floor(Math.min(t.value, t.target))}/${t.target}`;
      })
      .join('\n');

  const dailyDone = daily.items.filter((t) => t.done).length;
  const weeklyDone = weekly.items.filter((t) => t.done).length;

  const embed = baseEmbed({
    variant: 'primary',
    title: '🎯 Görevler & Seri',
    fields: [
      field('📅 Günlük Görevler', formatItems(daily.items) || 'Görev yok.'),
      field('📆 Haftalık Görevler', formatItems(weekly.items) || 'Görev yok.'),
      field(
        '🔥 Seri',
        `Mevcut: **${streak.current} gün**\n` +
          `En iyi: **${streak.best} gün**\n` +
          `Kalkanlar: **${streak.shields}**\n` +
          `Günlük tamamlama bonusu: **${config.quests.dailyCompletionBonus} puan**`,
      ),
    ],
    footer: `Günlük: ${dailyDone}/${daily.items.length} • Haftalık: ${weeklyDone}/${weekly.items.length}`,
    timestamp: now,
  });

  return { embeds: [embed], components: [] };
}

export { PERIOD_LABEL };
