import { PermissionError, ValidationError } from '../../core/errors.js';
import { CATEGORIES } from '../../core/constants.js';
import { successEmbed, warningEmbed } from '../../ui/embeds.js';

export const id = 'corr';

// customId: corr:approve|reject:<requestId>
export async function execute(interaction, ctx, args) {
  if (!(await ctx.services.discord.isManager(interaction.user.id))) throw new PermissionError();
  const action = args[1];
  const requestId = Number.parseInt(args[2], 10);
  if (!Number.isInteger(requestId)) throw new ValidationError('Geçersiz düzeltme talebi.');

  const row = ctx.services.db
    .prepare('SELECT * FROM correction_requests WHERE id = ?')
    .get(requestId);
  if (!row) throw new ValidationError('Düzeltme talebi bulunamadı.');
  if (row.status !== 'pending') throw new ValidationError('Bu talep zaten işlenmiş.');

  const now = Date.now();

  if (action === 'approve') {
    ctx.services.xp.applyChange({
      guildId: row.guild_id,
      userId: row.user_id,
      amount: -row.amount,
      category: CATEGORIES.MANUAL_REVERSAL,
      reason: `Düzeltme #${row.id}: ${row.reason}`,
      refKey: `correction:${row.id}`,
      actorId: interaction.user.id,
      now,
    });
    ctx.services.db
      .prepare(
        "UPDATE correction_requests SET status = 'approved', reviewer_id = ?, decided_at = ? WHERE id = ?",
      )
      .run(interaction.user.id, now, row.id);
    ctx.services.audit.log({
      guildId: row.guild_id,
      type: 'correction_approved',
      actorId: interaction.user.id,
      targetId: row.user_id,
      details: { requestId: row.id, ledgerId: row.ledger_id, amount: row.amount },
      now,
    });
    const embed = successEmbed({
      title: '✅ Düzeltme Onaylandı',
      description: `<@${row.user_id}> için **#${row.id}** talebi onaylandı; **-${row.amount}** puan geri alındı.`,
      footer: `Talep #${row.id}`,
    });
    await interaction.update({ embeds: [embed], components: [] });
    return;
  }

  if (action === 'reject') {
    ctx.services.db
      .prepare(
        "UPDATE correction_requests SET status = 'rejected', reviewer_id = ?, decided_at = ? WHERE id = ?",
      )
      .run(interaction.user.id, now, row.id);
    ctx.services.audit.log({
      guildId: row.guild_id,
      type: 'correction_rejected',
      actorId: interaction.user.id,
      targetId: row.user_id,
      details: { requestId: row.id },
      now,
    });
    const embed = warningEmbed({
      title: '❌ Düzeltme Reddedildi',
      description: `<@${row.user_id}> için **#${row.id}** talebi reddedildi.`,
      footer: `Talep #${row.id}`,
    });
    await interaction.update({ embeds: [embed], components: [] });
    return;
  }

  throw new ValidationError('Bilinmeyen düzeltme işlemi.');
}
