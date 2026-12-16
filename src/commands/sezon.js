import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, field, infoEmbed, successEmbed, warningEmbed } from '../ui/embeds.js';
import { deferEphemeral, respond } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('sezon')
  .setDescription('Sezon arşivini kapatır veya arşivlenmiş sıralamayı gösterir.')
  .addSubcommand((sub) =>
    sub
      .setName('kapat')
      .setDescription('Mevcut sıralamayı sezon olarak arşivler (Yönetici).')
      .addStringOption((o) =>
        o.setName('etiket').setDescription('Sezon etiketi').setRequired(false).setMaxLength(50),
      ),
  )
  .addSubcommand((sub) =>
    sub
      .setName('goster')
      .setDescription('Arşivlenmiş bir sezonun sıralamasını gösterir.')
      .addStringOption((o) =>
        o.setName('etiket').setDescription('Sezon etiketi (boşsa en son)').setRequired(false),
      ),
  )
  .addSubcommand((sub) => sub.setName('liste').setDescription('Arşivlenmiş sezonları listeler.'));

function rankingLines(rows, limit = 10) {
  return rows
    .slice(0, limit)
    .map((r, index) => `${index + 1}. <@${r.user_id}> — **${r.points}** puan`)
    .join('\n');
}

export async function execute(interaction, ctx) {
  const sub = interaction.options.getSubcommand();
  const guildId = ctx.config.guild.id;
  const discord = ctx.services.discord;

  if (sub === 'kapat') {
    if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();
    const label = interaction.options.getString('etiket') || undefined;

    await deferEphemeral(interaction);

    const { season, rows } = await ctx.services.season.close({
      label,
      actorId: interaction.user.id,
      now: Date.now(),
    });
    ctx.services.audit.log({
      guildId,
      type: 'season_closed',
      actorId: interaction.user.id,
      details: { label: season.label, entries: rows.length },
    });

    const embed = successEmbed({
      title: '🏁 Sezon Arşivlendi',
      description: `**${season.label}** sezonu kapatıldı ve ${rows.length} yetkili arşivlendi.`,
      fields: [
        field('🥇 İlk 3', rows.length > 0 ? rankingLines(rows, 3) : 'Kayıt yok.'),
        field('📅 Sezon Anahtarı', season.period_key, true),
      ],
      footer: `Sezon: ${season.label}`,
    });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  if (sub === 'goster') {
    const label = interaction.options.getString('etiket');
    const archive = label ? ctx.services.season.getByLabel(label) : ctx.services.season.latest();
    if (!archive) {
      await respond(interaction, {
        embeds: [warningEmbed('Sezon Bulunamadı', 'Bu etiketle arşivlenmiş bir sezon yok.')],
      });
      return;
    }
    const embed = baseEmbed({
      variant: 'info',
      title: `🏆 Sezon Sıralaması — ${archive.season.label}`,
      description: archive.rows.length > 0 ? rankingLines(archive.rows, 10) : 'Arşivde kayıt yok.',
      footer: `Sezon: ${archive.season.label} • Toplam ${archive.rows.length} kayıt`,
    });
    await respond(interaction, { embeds: [embed] });
    return;
  }

  if (sub === 'liste') {
    const seasons = ctx.services.season.list(10);
    if (seasons.length === 0) {
      await respond(interaction, { embeds: [infoEmbed('Arşivlenmiş sezon yok.')] });
      return;
    }
    const lines = seasons
      .map((s) => `**${s.label}** • ${s.period_key} • <t:${Math.floor(s.created_at / 1000)}:R>`)
      .join('\n');
    await respond(interaction, {
      embeds: [
        baseEmbed({
          variant: 'info',
          title: '🗂️ Sezon Arşivi',
          description: lines,
          footer: `Toplam ${seasons.length} sezon`,
        }),
      ],
    });
  }
}
