import { EmbedBuilder } from 'discord.js';
import { COLORS } from '../../ui/embeds.js';

export const id = 'reset';

// customId: reset:confirm:{nonce}:{invokerId}:{scope}:{targetId}
//           reset:cancel:{nonce}
export async function execute(interaction, ctx, args) {
  const action = args[1];
  const guildId = ctx.config.guild.id;

  if (action === 'cancel') {
    const embed = new EmbedBuilder()
      .setColor(COLORS.warning)
      .setTitle('İptal Edildi')
      .setDescription('Sıfırlama işlemi iptal edildi.');
    return interaction.update({ embeds: [embed], components: [] });
  }

  if (action !== 'confirm') return;

  const invokerId = args[3];
  const scope = args[4];
  const targetId = args[5] || '';

  if (interaction.user.id !== invokerId) {
    return interaction.reply({
      content: 'Bu işlemi yalnızca komutu kullanan kişi onaylayabilir.',
      ephemeral: true,
    });
  }
  if (!(await ctx.services.discord.isAdmin(interaction.user.id))) {
    return interaction.reply({ content: 'Yetkiniz bulunmuyor.', ephemeral: true });
  }

  let result;
  if (scope === 'user') {
    result = await ctx.services.reset.resetUser(guildId, targetId, interaction.user.id);
  } else {
    result = await ctx.services.reset.resetGuild(guildId, interaction.user.id);
  }

  const embed = new EmbedBuilder()
    .setColor(result.reset ? COLORS.success : COLORS.danger)
    .setTitle(result.reset ? 'Sıfırlama Tamamlandı' : 'Sıfırlama Başarısız')
    .setDescription(
      result.reset ? 'Veriler başarıyla sıfırlandı.' : `Sebep: ${result.reason || 'bilinmiyor'}`,
    );

  await interaction.update({ embeds: [embed], components: [] });
}
