import { baseEmbed, field, warningEmbed } from '../../ui/embeds.js';
import { respond } from '../../core/respond.js';

export const id = 'leave';

// customId: leave:approve:{id} | leave:reject:{id}
export async function execute(interaction, ctx, args) {
  const action = args[1];
  const requestId = Number(args[2]);
  const guildId = ctx.config.guild.id;

  if (!['approve', 'reject'].includes(action) || !Number.isInteger(requestId) || requestId <= 0) {
    return respond(interaction, { embeds: [warningEmbed('Geçersiz izin işlemi.')] });
  }

  if (!(await ctx.services.discord.isManager(interaction.user.id))) {
    return respond(interaction, {
      embeds: [warningEmbed('Bu işlem için yetkiniz bulunmuyor.')],
    });
  }

  // Aynı talebe eşzamanlı iki tıklamada yalnızca ilki işlem uygular.
  await ctx.services.mutex.runExclusive(`leave:req:${requestId}`, async () => {
    const req = ctx.services.leave.get(guildId, requestId);
    if (!req) {
      await respond(interaction, { embeds: [warningEmbed('İzin talebi bulunamadı.')] });
      return;
    }
    if (req.status !== 'pending') {
      await respond(interaction, { embeds: [warningEmbed('Bu talep zaten işlenmiş.')] });
      return;
    }

    let embed;
    if (action === 'approve') {
      await ctx.services.leave.approve(guildId, requestId, interaction.user.id);
      embed = baseEmbed({
        variant: 'success',
        title: '✅ İzin Onaylandı',
        description: `<@${req.user_id}> izni onaylandı.`,
        fields: [
          field('🆔 Talep', `#${requestId}`, true),
          field('🛡️ Onaylayan', `<@${interaction.user.id}>`, true),
        ],
      });
      const startLabel = new Date(req.start_at).toLocaleDateString('tr-TR', {
        timeZone: ctx.config.timezone,
      });
      await ctx.services.discord.dm(
        req.user_id,
        `✅ İzin talebiniz onaylandı.\nBaşlangıç: ${startLabel}`,
      );
    } else {
      await ctx.services.leave.reject(guildId, requestId, interaction.user.id);
      embed = baseEmbed({
        variant: 'danger',
        title: '❌ İzin Reddedildi',
        description: `<@${req.user_id}> izni reddedildi.`,
        fields: [
          field('🆔 Talep', `#${requestId}`, true),
          field('🛡️ Reddeden', `<@${interaction.user.id}>`, true),
        ],
      });
      await ctx.services.discord.dm(req.user_id, '❌ İzin talebiniz reddedildi.');
    }

    await interaction.update({ embeds: [embed], components: [] });
  });
}
