import { SlashCommandBuilder } from 'discord.js';
import { PermissionError, ValidationError } from '../core/errors.js';
import { CATEGORIES } from '../core/constants.js';
import { baseEmbed, field, successEmbed } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('puan-ekle')
  .setDescription('Bir yetkiliye manuel bonus puan ekler (Yönetici).')
  .addUserOption((o) => o.setName('kullanici').setDescription('Yetkili').setRequired(true))
  .addIntegerOption((o) =>
    o
      .setName('miktar')
      .setDescription('Eklenecek puan')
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
    amount,
    category: CATEGORIES.MANUAL_BONUS,
    reason,
    refKey: `manual:bonus:${target.id}:${interaction.id || now}`,
    actorId: interaction.user.id,
    now,
  });

  if (result.applied) {
    await ctx.services.activity.handle(guildId, target.id, now);
  }
  ctx.services.audit.log({
    guildId,
    type: 'manual_bonus',
    actorId: interaction.user.id,
    targetId: target.id,
    details: { amount, reason },
  });

  const channelId = ctx.config.channels.pointLog;
  if (channelId) {
    const embed = baseEmbed({
      variant: 'success',
      title: '➕ Manuel Puan Eklendi',
      fields: [
        field('👤 Yetkili', `<@${target.id}>`, true),
        field('➕ Puan', `+${result.amount}`, true),
        field('📝 Sebep', reason),
        field('🛡️ İşlemi Yapan', `<@${interaction.user.id}>`, true),
      ],
      timestamp: now,
    });
    await discord.sendMessage(channelId, { embeds: [embed] });
  }

  await interaction.editReply({
    embeds: [successEmbed(`<@${target.id}> kullanıcısına **+${result.amount}** puan eklendi.`)],
  });
}
