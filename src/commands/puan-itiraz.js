import { SlashCommandBuilder } from 'discord.js';
import { ValidationError } from '../core/errors.js';
import { baseEmbed, field, successEmbed, truncate } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';
import { button, row, SUCCESS, DANGER } from '../ui/components.js';

export const data = new SlashCommandBuilder()
  .setName('puan-itiraz')
  .setDescription('Bir puan hareketi için düzeltme talebi oluşturur.')
  .addIntegerOption((o) =>
    o
      .setName('islem')
      .setDescription('Puan hareketi (ledger) numarası')
      .setRequired(true)
      .setMinValue(1),
  )
  .addStringOption((o) =>
    o.setName('sebep').setDescription('Düzeltme gerekçesi').setRequired(true).setMaxLength(300),
  );

export async function execute(interaction, ctx) {
  const guildId = ctx.config.guild.id;
  const userId = interaction.user.id;
  const ledgerId = interaction.options.getInteger('islem');
  const reason = (interaction.options.getString('sebep') || '').trim();
  if (!reason) throw new ValidationError('Sebep boş olamaz.');

  const ledger = ctx.services.db
    .prepare('SELECT * FROM xp_ledger WHERE id = ? AND guild_id = ?')
    .get(ledgerId, guildId);
  if (!ledger) throw new ValidationError('Puan hareketi bulunamadı.');
  if (ledger.user_id !== userId) {
    throw new ValidationError('Yalnızca kendi puan hareketleriniz için talep oluşturabilirsiniz.');
  }
  if (ledger.amount <= 0) {
    throw new ValidationError('Yalnızca pozitif puan hareketleri için düzeltme istenebilir.');
  }

  const pending = ctx.services.db
    .prepare(
      "SELECT 1 FROM correction_requests WHERE guild_id = ? AND ledger_id = ? AND status = 'pending'",
    )
    .get(guildId, ledger.id);
  if (pending) {
    throw new ValidationError('Bu işlem için zaten bekleyen bir düzeltme talebi var.');
  }

  await deferEphemeral(interaction);

  const now = Date.now();
  const info = ctx.services.db
    .prepare(
      `INSERT INTO correction_requests
         (guild_id, ledger_id, user_id, amount, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    )
    .run(guildId, ledger.id, userId, ledger.amount, reason, now);
  const requestId = Number(info.lastInsertRowid);

  ctx.services.audit.log({
    guildId,
    type: 'correction_requested',
    actorId: userId,
    targetId: userId,
    details: { requestId, ledgerId: ledger.id, amount: ledger.amount, reason },
    now,
  });

  const channelId = ctx.config.channels.pointLog;
  const discord = ctx.services.discord;
  if (channelId && discord?.sendMessage) {
    const embed = baseEmbed({
      variant: 'warning',
      title: '🛠️ Düzeltme Talebi',
      description: `<@${userId}> **#${ledger.id}** numaralı **+${ledger.amount}** puan hareketi için düzeltme istiyor.`,
      fields: [
        field('📝 Sebep', reason),
        field('📒 Hareket', `\`${ledger.category}\` • ${truncate(ledger.reason || '—', 80)}`, true),
      ],
      footer: `Talep #${requestId}`,
    });
    const components = [
      row(
        button(`corr:approve:${requestId}`, '✅ Onayla', SUCCESS),
        button(`corr:reject:${requestId}`, '❌ Reddet', DANGER),
      ),
    ];
    await discord.sendMessage(channelId, { embeds: [embed], components });
  }

  await interaction.editReply({
    embeds: [
      successEmbed({
        title: '🛠️ Düzeltme Talebi Oluşturuldu',
        description: `#${requestId} numaralı talebiniz yönetici onayına gönderildi.`,
      }),
    ],
  });
}
