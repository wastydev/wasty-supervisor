import { SlashCommandBuilder } from 'discord.js';
import { renderStat } from '../ui/views.js';
import { PERIODS } from '../core/constants.js';

export const data = new SlashCommandBuilder()
  .setName('stat')
  .setDescription('Bir yetkilinin istatistiklerini gösterir.')
  .addUserOption((o) =>
    o.setName('kullanici').setDescription('Bakılacak yetkili (boşsa kendiniz)').setRequired(false),
  );

export async function execute(interaction, ctx) {
  const target = interaction.options.getUser('kullanici') || interaction.user;
  const { embeds, components } = await renderStat(ctx, target, PERIODS.ALL);
  await interaction.reply({ embeds, components, ephemeral: true });
}
