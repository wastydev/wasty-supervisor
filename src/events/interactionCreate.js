import { handleInteraction } from '../interactions/index.js';
import { handleInteractionError } from '../core/errorHandler.js';

export default {
  name: 'interactionCreate',
  once: false,
  async execute(client, ctx, interaction) {
    if (interaction.isChatInputCommand()) {
      const command = ctx.commands.get(interaction.commandName);
      if (!command) return;
      try {
        await command.execute(interaction, ctx);
      } catch (err) {
        await handleInteractionError(interaction, err, ctx);
      }
      return;
    }

    await handleInteraction(interaction, ctx);
  },
};
