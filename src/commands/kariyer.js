import { SlashCommandBuilder } from 'discord.js';
import { baseEmbed, field } from '../ui/embeds.js';
import { respond } from '../core/respond.js';

const STATUS_LABELS = {
  applied: 'Uygulandı',
  pending: 'Bekliyor',
  pending_approval: 'Onay Bekliyor',
  rejected: 'Reddedildi',
};

export const data = new SlashCommandBuilder()
  .setName('kariyer')
  .setDescription('Bir yetkilinin rütbe durumunu ve terfi geçmişini gösterir.')
  .addUserOption((o) =>
    o.setName('kullanici').setDescription('Yetkili (boşsa kendiniz)').setRequired(false),
  );

export async function execute(interaction, ctx) {
  const target = interaction.options.getUser('kullanici') || interaction.user;
  const guildId = ctx.config.guild.id;
  const now = Date.now();

  const member = ctx.services.xp.getMember(guildId, target.id) || {
    points: 0,
    rank_index: -1,
    promotion_hold_until: null,
  };
  const points = member.points || 0;
  const ranks = ctx.services.rank.getRanks();
  const targetIdx = ctx.services.rank.targetRankIndex(points);
  const currentIdx = member.rank_index >= 0 ? member.rank_index : targetIdx;
  const currentRank = ctx.services.rank.rankByIndex(currentIdx);
  const nextRank = ranks[currentIdx + 1] || null;

  const fields = [
    field('🎖️ Mevcut Rütbe', currentRank ? currentRank.label : '—', true),
    field('💰 Toplam Puan', `**${points}**`, true),
  ];

  if (nextRank) {
    const from = Math.max(0, currentRank?.minPoints ?? 0);
    const remaining = Math.max(0, nextRank.minPoints - points);
    fields.push(
      field(
        `⏭️ Sonraki Kademe: ${nextRank.label}`,
        `Kalan: **${remaining}** puan (${from} → ${nextRank.minPoints})`,
      ),
    );
  } else {
    fields.push(field('🏆 Kademe', 'En yüksek kademedesiniz!', true));
  }

  const holdUntil = member.promotion_hold_until;
  fields.push(
    field(
      '⏳ Terfi Bekletmesi',
      holdUntil && Number(holdUntil) > now
        ? `<t:${Math.floor(Number(holdUntil) / 1000)}:R> tarihine kadar`
        : 'Yok',
      true,
    ),
  );

  const rows = ctx.services.db
    .prepare('SELECT * FROM promotions WHERE guild_id = ? AND user_id = ? ORDER BY id DESC LIMIT 5')
    .all(guildId, target.id);
  const historyText =
    rows.length > 0
      ? rows
          .map((row) => {
            const label = STATUS_LABELS[row.status] || row.status;
            const from = row.from_key || 'Yetkisiz';
            return `**${row.rank_key}** (${from} → ${row.rank_key}) • ${label} • <t:${Math.floor(row.created_at / 1000)}:R>`;
          })
          .join('\n')
      : '—';
  fields.push(field('📜 Terfi Geçmişi', historyText));

  const embed = baseEmbed({
    variant: 'primary',
    title: `🧭 Yetkili Kariyeri — <@${target.id}>`,
    fields,
    footer: 'Kariyer Özeti',
  });

  await respond(interaction, { embeds: [embed] });
}
