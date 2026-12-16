import { PermissionError, ValidationError } from '../../core/errors.js';
import { successEmbed, warningEmbed } from '../../ui/embeds.js';

export const id = 'promo';

// customId: promo:approve|reject:<promotionId>
export async function execute(interaction, ctx, args) {
  if (!(await ctx.services.discord.isManager(interaction.user.id))) throw new PermissionError();
  const action = args[1];
  const promotionId = Number.parseInt(args[2], 10);
  if (!Number.isInteger(promotionId)) throw new ValidationError('Geçersiz terfi talebi.');

  const row = ctx.services.db.prepare('SELECT * FROM promotions WHERE id = ?').get(promotionId);
  if (!row) throw new ValidationError('Terfi talebi bulunamadı.');

  if (action === 'approve') {
    await ctx.services.rank.approvePromotion(promotionId, interaction.user.id, Date.now());
    ctx.services.audit.log({
      guildId: row.guild_id,
      type: 'promotion_approved',
      actorId: interaction.user.id,
      targetId: row.user_id,
      details: { rankKey: row.rank_key, promotionId: row.id },
    });
    const embed = successEmbed({
      title: '✅ Terfi Onaylandı',
      description: `<@${row.user_id}> için **${row.rank_key}** terfisi onaylandı.`,
      footer: `Talep #${row.id}`,
    });
    await interaction.update({ embeds: [embed], components: [] });
    return;
  }

  if (action === 'reject') {
    ctx.services.rank.rejectPromotion(promotionId, interaction.user.id, Date.now());
    ctx.services.audit.log({
      guildId: row.guild_id,
      type: 'promotion_rejected',
      actorId: interaction.user.id,
      targetId: row.user_id,
      details: { rankKey: row.rank_key, promotionId: row.id },
    });
    const embed = warningEmbed({
      title: '❌ Terfi Reddedildi',
      description: `<@${row.user_id}> için **${row.rank_key}** terfi talebi reddedildi.`,
      footer: `Talep #${row.id}`,
    });
    await interaction.update({ embeds: [embed], components: [] });
    return;
  }

  throw new ValidationError('Bilinmeyen terfi işlemi.');
}
