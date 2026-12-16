import { renderTop } from '../../ui/views.js';

export const id = 'top';

// customId: top:page:{category}:{period}:{page}
export async function execute(interaction, ctx, args) {
  const category = args[2] || 'genel';
  const period = args[3] || 'all';
  const page = Math.max(0, parseInt(args[4], 10) || 0);

  const { embeds, components } = await renderTop(
    ctx,
    category,
    period,
    page,
    interaction.user?.id || null,
  );
  await interaction.update({ embeds, components });
}
