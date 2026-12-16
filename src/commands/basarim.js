import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { COLORS } from '../ui/embeds.js';

export const data = new SlashCommandBuilder()
  .setName('basarim')
  .setDescription('Başarım (rozet) listenizi gösterir.');

export async function execute(interaction, ctx) {
  const guildId = ctx.config.guild.id;
  const userId = interaction.user.id;
  const achievements = ctx.config.achievements || [];

  const unlocked = new Set(
    ctx.services.db
      .prepare(
        'SELECT achievement_key FROM achievements_unlocked WHERE guild_id = ? AND user_id = ?',
      )
      .all(guildId, userId)
      .map((r) => r.achievement_key),
  );

  const lines = achievements.length
    ? achievements
        .map((a) => `${unlocked.has(a.key) ? '✅' : '🔒'} **${a.label}** — ${a.description || ''}`)
        .join('\n')
    : 'Henüz başarım tanımlanmamış.';

  const embed = new EmbedBuilder()
    .setColor(COLORS.primary)
    .setTitle('🎖️ Başarımlar')
    .setDescription(lines)
    .setTimestamp(new Date());

  await interaction.reply({ embeds: [embed], ephemeral: true });
}
