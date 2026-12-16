import { registerJobs } from '../schedules/jobs.js';

export default {
  name: 'ready',
  once: true,
  async execute(client, ctx) {
    const guildId = ctx.config.guild.id;
    ctx.logger.info(`Bot giriş yaptı: ${client.user.tag}`);

    try {
      await ctx.services.invite.cacheInvites(guildId);
    } catch (err) {
      ctx.logger.warn('Davet önbelleği alınamadı (Manage Server yetkisi gerekli):', err.message);
    }

    // Yetkili listesi önbelleğini ısıt (panel/radar senkron erişim için).
    try {
      await ctx.services.discord.staffUserIds();
    } catch (err) {
      ctx.logger.warn('Yetkili üye listesi alınamadı:', err.message);
    }

    // Çökme sonrası açık ses segmentlerini doğrulamadan kapat.
    ctx.services.voice.closeStaleSegments(guildId);

    // Zamanlanmış görevleri kur ve kaçırılanları tamamla.
    registerJobs(ctx.scheduler, ctx);
    await ctx.scheduler.runCatchUp();

    // Panel varsa oluştur/yenile.
    try {
      if (ctx.config.panel?.enabled && ctx.config.channels?.panel) {
        await ctx.services.panel.createOrUpdate(guildId, ctx.config.channels.panel);
      } else {
        await ctx.services.panel.refresh(guildId);
      }
    } catch (err) {
      ctx.logger.warn('Panel başlatılamadı/yenilenemedi:', err.message);
    }
  },
};
