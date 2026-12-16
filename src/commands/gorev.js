import { SlashCommandBuilder } from 'discord.js';
import { renderGorev } from '../ui/views.js';

export const data = new SlashCommandBuilder()
  .setName('gorev')
  .setDescription('Günlük/haftalık görevlerinizi ve serinizi gösterir.');

export async function execute(interaction, ctx) {
  if (!ctx.config.quests?.enabled) {
    return interaction.reply({ content: 'Görev sistemi şu anda kapalı.', ephemeral: true });
  }
  const { embeds, components } = renderGorev(ctx, interaction.user.id);
  await interaction.reply({ embeds, components, ephemeral: true });
}
