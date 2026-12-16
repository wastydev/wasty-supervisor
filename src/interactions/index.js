import { handleInteractionError } from '../core/errorHandler.js';
import { respond } from '../core/respond.js';
import { warningEmbed } from '../ui/embeds.js';

// Buton/menü/modal etkileşimlerini customId önekiyle yönlendirir.
export async function handleInteraction(interaction, ctx) {
  if (
    !interaction.isButton() &&
    !interaction.isStringSelectMenu() &&
    !interaction.isModalSubmit()
  ) {
    return;
  }

  const customId = interaction.customId || '';
  const parts = customId.split(':');
  const prefix = parts[0];

  const handler = ctx.interactionHandlers?.get(prefix);
  if (!handler) {
    ctx.logger?.warn?.(`Bilinmeyen etkileşim: ${customId}`);
    try {
      await respond(interaction, {
        embeds: [warningEmbed('Bu işlem artık kullanılamıyor. Lütfen komutu yeniden çalıştırın.')],
      });
    } catch (err) {
      await handleInteractionError(interaction, err, ctx);
    }
    return;
  }

  try {
    await handler(interaction, ctx, parts);
  } catch (err) {
    if (typeof ctx.reportError === 'function') {
      try {
        await ctx.reportError(interaction, err);
      } catch (reportErr) {
        await handleInteractionError(interaction, reportErr, ctx);
      }
    } else {
      await handleInteractionError(interaction, err, ctx);
    }
  }
}
