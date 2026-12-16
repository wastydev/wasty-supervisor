import { handleInteractionError } from '../core/errorHandler.js';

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
  if (!handler) return;

  try {
    await handler(interaction, ctx, parts);
  } catch (err) {
    if (typeof ctx.reportError === 'function') {
      await ctx.reportError(interaction, err);
    } else {
      await handleInteractionError(interaction, err, ctx);
    }
  }
}
