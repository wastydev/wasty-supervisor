import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { successEmbed, warningEmbed } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('rutbe-senkron')
  .setDescription('Rütbe rollerini puanlara göre yeniden hizalar (Yönetici).')
  .addUserOption((o) =>
    o
      .setName('kullanici')
      .setDescription('Yalnızca bu yetkiliyi senkronla (boşsa tümü)')
      .setRequired(false),
  );

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const target = interaction.options.getUser('kullanici');

  await deferEphemeral(interaction);

  const users = target ? [target.id] : [...(await discord.staffUserIds())];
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
