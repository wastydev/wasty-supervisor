import { SlashCommandBuilder } from 'discord.js';
import { renderGorev } from '../ui/views.js';
import { warningEmbed } from '../ui/embeds.js';
import { respond } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('gorev')
  .setDescription('Günlük/haftalık görevlerinizi ve serinizi gösterir.');

export async function execute(interaction, ctx) {
  if (!ctx.config.quests?.enabled) {
    return respond(interaction, { embeds: [warningEmbed('Görev sistemi şu anda kapalı.')] });
  }
  const { embeds, components } = renderGorev(ctx, interaction.user.id);
  await respond(interaction, { embeds, components });
}
