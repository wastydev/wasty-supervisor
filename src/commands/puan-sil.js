import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { CATEGORIES } from '../core/constants.js';
import { COLORS } from '../ui/embeds.js';

export const data = new SlashCommandBuilder()
  .setName('puan-sil')
  .setDescription('Bir yetkiliden manuel ceza puanı düşer (Yönetici).')
  .addUserOption((o) => o.setName('kullanici').setDescription('Yetkili').setRequired(true))
  .addIntegerOption((o) =>
    o
      .setName('miktar')
      .setDescription('Düşülecek puan')
      .setRequired(true)
      .setMinValue(1)
      .setMaxValue(100000),
  )
  .addStringOption((o) => o.setName('sebep').setDescription('Sebep').setRequired(true));

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const target = interaction.options.getUser('kullanici', true);
  const amount = interaction.options.getInteger('miktar', true);
  const reason = interaction.options.getString('sebep', true);
  const now = Date.now();

  const result = ctx.services.xp.applyChange({
    guildId,
    userId: target.id,
    amount: -amount,
    category: CATEGORIES.MANUAL_PENALTY,
    reason,
    refKey: `manual:penalty:${target.id}:${interaction.id || now}`,
    actorId: interaction.user.id,
    now,
  });

  if (result.applied) {
    await ctx.services.activity.handle(guildId, target.id, now);
  }
  ctx.services.audit.log({
    guildId,
    type: 'manual_penalty',
    actorId: interaction.user.id,
    targetId: target.id,
    details: { amount, reason },
  });

  const channelId = ctx.config.channels.pointLog;
  if (channelId) {
    const embed = new EmbedBuilder()
      .setColor(COLORS.danger)
      .setTitle('➖ Manuel Puan Düşüldü')
      .addFields(
        { name: 'Yetkili', value: `<@${target.id}>` },
        { name: 'Puan', value: `-${Math.abs(result.amount)}` },
        { name: 'Sebep', value: reason },
        { name: 'İşlemi Yapan', value: `<@${interaction.user.id}>` },
      )
      .setTimestamp(new Date(now));
    await discord.sendMessage(channelId, { embeds: [embed] });
  }

  const actual = Math.abs(result.amount);
  const clamped = actual < amount ? ` (0'da sınırlandı)` : '';
  await interaction.reply({
    content: `<@${target.id}> kullanıcısından **-${actual}** puan düşüldü${clamped}.`,
    ephemeral: true,
  });
}
