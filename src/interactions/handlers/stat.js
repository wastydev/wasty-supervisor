import { renderStat } from '../../ui/views.js';
import { PERIODS } from '../../core/constants.js';

export const id = 'stat';

// customId: stat:filter:{period}:{targetId}
export async function execute(interaction, ctx, args) {
  const periodArg = args[2];
  const period =
    periodArg === 'daily' ? PERIODS.DAILY : periodArg === 'weekly' ? PERIODS.WEEKLY : PERIODS.ALL;
  const targetId = args[3] || interaction.user?.id;
  const target = interaction.guild?.members?.cache?.get(targetId)?.user ||
    interaction.client?.users?.cache?.get(targetId) ||
    interaction.user || {
      id: targetId,
      username: 'Bilinmeyen',
      displayName: null,
      displayAvatarURL: () => null,
    };

  const { embeds, components } = await renderStat(ctx, target, period);
  await interaction.update({ embeds, components });
}
