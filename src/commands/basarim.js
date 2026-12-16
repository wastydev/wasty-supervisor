import { SlashCommandBuilder } from 'discord.js';
import { baseEmbed } from '../ui/embeds.js';
import { respond } from '../core/respond.js';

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

  const unlockedCount = achievements.filter((a) => unlocked.has(a.key)).length;
  const lines = achievements.length
    ? achievements
        .map((a) => `${unlocked.has(a.key) ? '✅' : '🔒'} **${a.label}** — ${a.description || ''}`)
        .join('\n')
    : 'Henüz başarım tanımlanmamış.';

  const embed = baseEmbed({
    variant: 'primary',
    title: '🎖️ Başarımlar',
    description: lines,
    footer: achievements.length ? `Açılan: ${unlockedCount}/${achievements.length}` : undefined,
  });

  await respond(interaction, { embeds: [embed] });
}
