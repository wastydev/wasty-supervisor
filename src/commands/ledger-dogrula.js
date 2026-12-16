import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, field, successEmbed } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('ledger-dogrula')
  .setDescription('Önbellek puanlarını xp_ledger toplamıyla karşılaştırır (Yönetici).')
  .addBooleanOption((o) =>
    o.setName('duzelt').setDescription('Uyumsuzlukları ledger toplamından onar').setRequired(false),
  );

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const shouldFix = interaction.options.getBoolean?.('duzelt') ?? false;

  await deferEphemeral(interaction);

  const mismatches = ctx.services.xp.verifyTotals(guildId);
  if (mismatches.length === 0) {
    await interaction.editReply({
      embeds: [
        successEmbed({
          title: '✅ Ledger Tutarlı',
          description: 'Tüm önbellek puanları ledger ile uyumlu.',
        }),
      ],
    });
    return;
  }

  if (shouldFix) {
    ctx.services.xp.rebuildTotals(guildId);
    const remaining = ctx.services.xp.verifyTotals(guildId);
    ctx.services.audit.log({
      guildId,
      type: 'ledger_repair',
      actorId: interaction.user.id,
      details: { fixed: mismatches.length, remaining: remaining.length },
    });
    await interaction.editReply({
      embeds: [
        successEmbed({
          title: '🛠️ Ledger Düzeltildi',
          description: `${mismatches.length} üyenin puanı ledger toplamından yeniden hesaplandı. Kalan uyumsuzluk: ${remaining.length}.`,
        }),
      ],
    });
    return;
  }

  const lines = mismatches
    .slice(0, 10)
    .map((m) => `<@${m.userId}> — önbellek: **${m.cached}** • ledger: **${m.ledger}**`);
  const embed = baseEmbed({
    variant: 'warning',
    title: '⚠️ Ledger Uyumsuzluğu',
    description: `${mismatches.length} üyede fark bulundu.`,
    fields: [field('📋 Detaylar', lines.join('\n'))],
    footer: 'Onarmak için duzelt:true kullanın',
  });
  await interaction.editReply({ embeds: [embed] });
}
