import { warningEmbed } from '../../ui/embeds.js';
import { respond } from '../../core/respond.js';

export const id = 'panel';

// customId: panel:refresh | panel:page:{n} | panel:event:{presetKey} | panel:stop
export async function execute(interaction, ctx, args) {
  const guildId = ctx.config.guild.id;
  const now = Date.now();

  if (!(await ctx.services.discord.isManager(interaction.user.id))) {
    return respond(interaction, {
      embeds: [warningEmbed('Bu işlem için yetkiniz bulunmuyor.')],
    });
  }

  const action = args[1];

  // Mevcut sayfayı embed footer'dan oku.
  let page = 0;
  const footer = interaction.message?.embeds?.[0]?.footer?.text || '';
  const pageMatch = footer.match(/Sayfa (\d+)\/(\d+)/);
  if (pageMatch) page = Math.max(0, Number(pageMatch[1]) - 1);

  if (action === 'page') {
    page = Math.max(0, parseInt(args[2], 10) || 0);
  } else if (action === 'event') {
    const presetKey = args[2];
    const preset = (ctx.config.events.presets || []).find((p) => p.key === presetKey);
    if (!preset) {
      return respond(interaction, {
        embeds: [warningEmbed('Bilinmeyen etkinlik ön ayarı.')],
      });
    }
    ctx.services.event.startEvent({
      label: preset.label,
      multiplier: preset.multiplier,
      durationHours: preset.durationHours,
      createdBy: interaction.user.id,
      now,
    });
  } else if (action === 'stop') {
    ctx.services.event.stopEvent(now);
  } else if (action !== 'refresh') {
    return respond(interaction, { embeds: [warningEmbed('Bilinmeyen panel işlemi.')] });
  }

  const { payload, signature } = ctx.services.panel.render(guildId, { page, now });
  ctx.services.panel.updateHash(signature);
  await interaction.update(payload);
}
