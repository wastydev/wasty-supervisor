import { SlashCommandBuilder } from 'discord.js';
import { PermissionError, ValidationError } from '../core/errors.js';
import { CATEGORIES } from '../core/constants.js';
import { baseEmbed, field } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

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
  .addStringOption((o) =>
    o.setName('sebep').setDescription('Sebep').setRequired(true).setMaxLength(300),
  );

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const target = interaction.options.getUser('kullanici', true);
  const amount = interaction.options.getInteger('miktar', true);
  const reason = (interaction.options.getString('sebep', true) || '').trim();
  if (!reason) throw new ValidationError('Sebep boş olamaz.');
  const now = Date.now();

  await deferEphemeral(interaction);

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
    const embed = baseEmbed({
      variant: 'danger',
      title: '➖ Manuel Puan Düşüldü',
      fields: [
        field('👤 Yetkili', `<@${target.id}>`, true),
        field('➖ Puan', `-${Math.abs(result.amount)}`, true),
        field('📝 Sebep', reason),
        field('🛡️ İşlemi Yapan', `<@${interaction.user.id}>`, true),
      ],
      timestamp: now,
    });
    await discord.sendMessage(channelId, { embeds: [embed] });
  }

  const actual = Math.abs(result.amount);
  const clamped = actual < amount ? ` (0'da sınırlandı)` : '';
  await interaction.editReply({
    embeds: [
      baseEmbed({
        variant: 'warning',
        title: '➖ Puan Düşüldü',
        description: `<@${target.id}> kullanıcısından **-${actual}** puan düşüldü${clamped}.`,
      }),
    ],
  });
}
