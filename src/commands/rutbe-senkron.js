import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';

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

  await interaction.deferReply({ ephemeral: true });

  const users = target ? [target.id] : [...(await discord.staffUserIds())];
  let changed = 0;
  for (const userId of users) {
    const res = await ctx.services.rank.sync(guildId, userId, { now: Date.now() });
    if (res.changed) changed += 1;
  }

  await interaction.editReply({
    content: `Senkronizasyon tamamlandı. ${users.length} yetkili kontrol edildi, ${changed} rütbe güncellendi.`,
  });
}
