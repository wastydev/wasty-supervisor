import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, field, successEmbed, warningEmbed } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('rutbe-senkron')
  .setDescription('Rütbe rollerini puanlara göre yeniden hizalar (Yönetici).')
  .addUserOption((o) =>
    o
      .setName('kullanici')
      .setDescription('Yalnızca bu yetkiliyi senkronla (boşsa tümü)')
      .setRequired(false),
  )
  .addBooleanOption((o) =>
    o
      .setName('deneme')
      .setDescription('Yalnızca raporla; rol ve veri değiştirme')
      .setRequired(false),
  );

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const target = interaction.options.getUser('kullanici');
  const dryRun = interaction.options.getBoolean?.('deneme') ?? false;

  await deferEphemeral(interaction);

  const users = target ? [target.id] : [...(await discord.staffUserIds())];

  if (dryRun) {
    const previews = [];
    let failed = 0;
    for (const userId of users) {
      try {
        const preview = ctx.services.rank.previewSync(guildId, userId, { now: Date.now() });
        if (preview.changed) previews.push({ userId, ...preview });
      } catch (err) {
        failed += 1;
        ctx.logger?.warn?.('Rütbe deneme hatası', {
          userId,
          error: err?.message ?? String(err),
        });
      }
    }

    const lines = previews.length
      ? previews
          .map(
            (p) =>
              `<@${p.userId}>: ${p.from || 'Yetkisiz'} → **${p.to}** (${p.direction === 'demote' ? 'düşüş' : 'terfi'})`,
          )
          .join('\n')
      : 'Değişiklik olmazdı.';
    const summary = `Deneme modu: ${users.length} yetkili kontrol edildi, ${previews.length} değişiklik olurdu${failed > 0 ? `, ${failed} yetkili atlandı` : ''}.`;

    const embed = baseEmbed({
      variant: 'info',
      title: '🧪 Rütbe Senkronu (Deneme Modu)',
      description: summary,
      fields: [field('📋 Değişiklikler', lines)],
      footer: 'Deneme modu — hiçbir rol değiştirilmedi',
    });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  let changed = 0;
  let failed = 0;
  for (const userId of users) {
    try {
      const res = await ctx.services.rank.sync(guildId, userId, { now: Date.now() });
      if (res.changed) changed += 1;
    } catch (err) {
      failed += 1;
      ctx.logger?.warn?.('Rütbe senkronizasyon hatası', {
        userId,
        error: err?.message ?? String(err),
      });
    }
  }

  let summary = `Senkronizasyon tamamlandı. ${users.length} yetkili kontrol edildi, ${changed} rütbe güncellendi`;
  if (failed > 0) summary += `, ${failed} yetkili atlandı`;
  summary += '.';
  const embed = failed > 0 ? warningEmbed(summary) : successEmbed(summary);
  await interaction.editReply({ embeds: [embed] });
}
