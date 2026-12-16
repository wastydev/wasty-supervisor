import { baseEmbed, field, warningEmbed } from '../../ui/embeds.js';
import { respond } from '../../core/respond.js';

export const id = 'reset';

const USED_NONCE_TTL_MS = 10 * 60 * 1000;
const usedNonces = new Map();

function pruneUsedNonces(now) {
  for (const [nonce, at] of usedNonces) {
    if (now - at > USED_NONCE_TTL_MS) usedNonces.delete(nonce);
  }
}

// customId: reset:confirm:{nonce}:{invokerId}:{scope}:{targetId}
//           reset:cancel:{nonce}:{invokerId}
export async function execute(interaction, ctx, args) {
  const action = args[1];
  const nonce = args[2];
  const invokerId = args[3];
  const guildId = ctx.config.guild.id;
  const now = Date.now();

  if (action === 'cancel') {
    if (!nonce || !invokerId || interaction.user.id !== invokerId) {
      return respond(interaction, {
        embeds: [warningEmbed('Bu işlemi yalnızca komutu kullanan kişi iptal edebilir.')],
      });
    }
    const embed = baseEmbed({
      variant: 'warning',
      title: '❌ İptal Edildi',
      description: 'Sıfırlama işlemi iptal edildi.',
    });
    return interaction.update({ embeds: [embed], components: [] });
  }

  if (action !== 'confirm') {
    return respond(interaction, { embeds: [warningEmbed('Bilinmeyen sıfırlama işlemi.')] });
  }

  const scope = args[4];
  const targetId = args[5] || '';
  if (
    !nonce ||
    !invokerId ||
    !['user', 'guild'].includes(scope) ||
    (scope === 'user' && !targetId)
  ) {
    return respond(interaction, { embeds: [warningEmbed('Geçersiz sıfırlama isteği.')] });
  }

  if (interaction.user.id !== invokerId) {
    return respond(interaction, {
      embeds: [warningEmbed('Bu işlemi yalnızca komutu kullanan kişi onaylayabilir.')],
    });
  }
  if (!(await ctx.services.discord.isAdmin(interaction.user.id))) {
    return respond(interaction, {
      embeds: [warningEmbed('Bu işlem için yetkiniz bulunmuyor.')],
    });
  }

  pruneUsedNonces(now);
  if (usedNonces.has(nonce)) {
    return respond(interaction, {
      embeds: [
        warningEmbed('Bu onay zaten kullanıldı. Yeni bir sıfırlama için komutu tekrar çalıştırın.'),
      ],
    });
  }
  // Onayı işlemden önce tüket: çift tıklama/paralel istek ikinci kez sıfırlamasın.
  usedNonces.set(nonce, now);

  const result =
    scope === 'user'
      ? await ctx.services.reset.resetUser(guildId, targetId, interaction.user.id)
      : await ctx.services.reset.resetGuild(guildId, interaction.user.id);

  const embed = baseEmbed({
    variant: result.reset ? 'success' : 'danger',
    title: result.reset ? '✅ Sıfırlama Tamamlandı' : '❌ Sıfırlama Başarısız',
    description: result.reset
      ? 'Veriler başarıyla sıfırlandı.'
      : `Sebep: ${result.reason || 'bilinmiyor'}`,
    fields: [
      field('🎯 Kapsam', scope === 'user' ? `<@${targetId}>` : 'Tüm sunucu', true),
      field('🛡️ Onaylayan', `<@${interaction.user.id}>`, true),
    ],
  });

  await interaction.update({ embeds: [embed], components: [] });
}
