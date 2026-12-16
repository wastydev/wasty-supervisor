import { SlashCommandBuilder } from 'discord.js';
import { PermissionError, ValidationError } from '../core/errors.js';
import { successEmbed } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('yetkili-panel')
  .setDescription('Canlı yetkili denetim panelini oluşturur/günceller (Yönetici).');

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isManager(interaction.user.id))) throw new PermissionError();

  if (!ctx.config.panel?.enabled) throw new ValidationError('Canlı panel kapalı.');
  const channelId = ctx.config.channels.panel;
  if (!channelId) {
    throw new ValidationError('Panel kanalı yapılandırılmamış (config.channels.panel).');
  }

  await deferEphemeral(interaction);

  const signature = await ctx.services.panel.createOrUpdate(
    ctx.config.guild.id,
    channelId,
    Date.now(),
  );
  if (!signature) {
    throw new ValidationError(
      'Panel mesajı oluşturulamadı: kanal erişimi, bot yetkisi (izin) veya mevcut mesaj erişimi kontrol edin.',
    );
  }

  await interaction.editReply({ embeds: [successEmbed('✅ Panel güncellendi.')] });
}
