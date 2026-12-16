import { EmbedBuilder } from 'discord.js';
import { COLORS } from '../../ui/embeds.js';

export const id = 'leave';

// customId: leave:approve:{id} | leave:reject:{id}
export async function execute(interaction, ctx, args) {
  const action = args[1];
  const requestId = Number(args[2]);
  const guildId = ctx.config.guild.id;

  if (!(await ctx.services.discord.isManager(interaction.user.id))) {
    return interaction.reply({ content: 'Bu işlem için yetkiniz bulunmuyor.', ephemeral: true });
  }

  const req = ctx.services.leave.get(guildId, requestId);
  if (!req || req.status !== 'pending') {
    return interaction.reply({ content: 'Bu talep zaten işlenmiş.', ephemeral: true });
  }

  const embed = new EmbedBuilder().setTimestamp(new Date());
  if (action === 'approve') {
    await ctx.services.leave.approve(guildId, requestId, interaction.user.id);
    embed
      .setColor(COLORS.success)
      .setTitle('✅ İzin Onaylandı')
      .setDescription(`<@${req.user_id}> izni onaylandı.`);
    await ctx.services.discord.dm(
      req.user_id,
      `✅ İzin talebiniz onaylandı.\nBaşlangıç: ${new Date(req.start_at).toLocaleDateString('tr-TR')}`,
    );
  } else {
    await ctx.services.leave.reject(guildId, requestId, interaction.user.id);
    embed
      .setColor(COLORS.danger)
      .setTitle('❌ İzin Reddedildi')
      .setDescription(`<@${req.user_id}> izni reddedildi.`);
    await ctx.services.discord.dm(req.user_id, '❌ İzin talebiniz reddedildi.');
  }

  await interaction.update({ embeds: [embed], components: [] });
}
