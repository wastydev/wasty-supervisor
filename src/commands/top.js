import { SlashCommandBuilder } from 'discord.js';
import { renderTop } from '../ui/views.js';
import { LEADERBOARD_CATEGORIES } from '../core/constants.js';

const categoryChoices = LEADERBOARD_CATEGORIES.map((c) => ({ name: c.label, value: c.value }));

export const data = new SlashCommandBuilder()
  .setName('top')
  .setDescription('Yetkililer arası sıralama.')
  .addStringOption((o) =>
    o
      .setName('kategori')
      .setDescription('Sıralama kategorisi')
      .setRequired(false)
      .addChoices(...categoryChoices),
  )
  .addStringOption((o) =>
    o
      .setName('donem')
      .setDescription('Zaman aralığı')
      .setRequired(false)
      .addChoices(
        { name: 'Tüm Zamanlar', value: 'all' },
        { name: 'Günlük', value: 'daily' },
        { name: 'Haftalık', value: 'weekly' },
      ),
  );

export async function execute(interaction, ctx) {
  const category = interaction.options.getString('kategori') || 'genel';
  const period = interaction.options.getString('donem') || 'all';
  const { embeds, components } = await renderTop(ctx, category, period, 0, interaction.user.id);
  await interaction.reply({ embeds, components, ephemeral: true });
}
