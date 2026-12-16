import { AppError } from './errors.js';
import { respond } from './respond.js';
import { baseEmbed, errorEmbed, warningEmbed } from '../ui/embeds.js';

// Kullanıcıya teknik detay sızdırmadan hata yönetimi.
export async function handleInteractionError(interaction, err, ctx) {
  const logger = ctx.logger;
  const isAppError = err instanceof AppError;

  if (!isAppError) {
    logger.error('Interaction hatası:', err);
    await reportToErrorChannel(ctx, err);
  }

  const message = isAppError
    ? err.userMessage
    : 'Bir hata oluştu. Lütfen daha sonra tekrar deneyin.';
  const ephemeral = isAppError ? err.ephemeral : true;
  const embed = isAppError ? warningEmbed(message) : errorEmbed(message);

  try {
    await respond(interaction, { embeds: [embed], ephemeral });
  } catch (replyErr) {
    logger.error('Hata yanıtı gönderilemedi:', replyErr);
  }
}

async function reportToErrorChannel(ctx, err) {
  const channelId = ctx.config.channels.errorLog;
  if (!channelId || !ctx.services.discord.sendMessage) return;
  try {
    await ctx.services.discord.sendMessage(channelId, {
      embeds: [
        baseEmbed({
          variant: 'danger',
          title: 'Beklenmeyen Hata',
          description: formatErrorForChannel(err),
        }),
      ],
    });
  } catch {
    /* hata kanalı da çalışmıyorsa sessizce geç */
  }
}

/**
 * Hata kanalına gidecek mesaj: ham `err.message`/stack yerine yalnız hata adı
 * (ve varsa kısa hata kodu). Teknik ayrıntı yalnız sunucu loglarında kalır.
 * @param {unknown} err
 * @returns {string}
 */
export function formatErrorForChannel(err) {
  const name = err && err.name ? String(err.name) : 'Error';
  const code = err && typeof err.code === 'string' && err.code ? ` (kod: \`${err.code}\`)` : '';
  return `⚠️ **Beklenmeyen hata:** \`${name}\`${code} — ayrıntılar sunucu loglarında.`;
}

// Proses seviyesi korumalar.
export function installProcessHandlers(ctx, shutdown) {
  process.on('unhandledRejection', (reason) => {
    ctx.logger.error('unhandledRejection:', reason);
  });

  process.on('uncaughtException', (err) => {
    ctx.logger.error('uncaughtException:', err);
    // Kritik hata: graceful shutdown ile PM2'nin yeniden başlatmasına izin ver.
    shutdown(1);
  });
}
