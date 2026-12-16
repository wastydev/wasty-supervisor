import { handleInteraction } from '../interactions/index.js';
import { handleInteractionError } from '../core/errorHandler.js';
import { respond } from '../core/respond.js';
import { warningEmbed } from '../ui/embeds.js';

export default {
  name: 'interactionCreate',
  once: false,
  async execute(client, ctx, interaction) {
    try {
      if (interaction.isChatInputCommand()) {
        const command = ctx.commands.get(interaction.commandName);
        if (!command) {
          ctx.logger?.warn?.(`Bilinmeyen komut: ${interaction.commandName}`);
          await respond(interaction, {
            embeds: [
              warningEmbed('Bu komut artık kullanılamıyor. Lütfen komutları yeniden yükleyin.'),
            ],
          });
          return;
        }
        await command.execute(interaction, ctx);
        return;
      }

      await handleInteraction(interaction, ctx);
    } catch (err) {
      await handleInteractionError(interaction, err, ctx);
    }
  },
};
