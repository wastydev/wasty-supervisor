export default {
  name: 'messageCreate',
  once: false,
  async execute(client, ctx, message) {
    if (!message.guild) return;
    if (message.guild.id !== ctx.config.guild.id) return;

    try {
      ctx.services.message.handleMessage(message);
    } catch (err) {
      ctx.logger.error('messageCreate hatası:', err);
    }

    // Kayıt log kanalı ayrıştırıcısı (birincil kayıt yöntemi).
    try {
      ctx.services.registration.handleLogMessage(message);
    } catch (err) {
      ctx.logger.error('Kayıt log ayrıştırma hatası:', err);
    }
  },
};
