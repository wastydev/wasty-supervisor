import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, truncate } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

const PAGE_SIZE = 5;

const TYPE_CHOICES = [
  { name: 'Manuel Bonus', value: 'manual_bonus' },
  { name: 'Manuel Ceza', value: 'manual_penalty' },
  { name: 'Manuel Geri Alma', value: 'manual_reversal' },
  { name: 'Kullanıcı Sıfırlama', value: 'reset_user' },
  { name: 'Sunucu Sıfırlama', value: 'reset_guild' },
  { name: 'Harici Kayıt Reddi', value: 'external_registration_rejected' },
];

export const data = new SlashCommandBuilder()
  .setName('denetim')
  .setDescription('Denetim günlüğü kayıtlarını listeler (Yönetici).')
  .addStringOption((o) =>
    o
      .setName('tur')
      .setDescription('Olay türüne göre filtrele')
      .setRequired(false)
      .addChoices(...TYPE_CHOICES),
  )
  .addUserOption((o) =>
    o
      .setName('kullanici')
      .setDescription('İşlemi yapan veya hedef kullanıcıya göre filtrele')
      .setRequired(false),
  )
  .addIntegerOption((o) =>
    o.setName('sayfa').setDescription('Sayfa').setMinValue(1).setRequired(false),
  );

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const type = interaction.options.getString('tur') || null;
  const user = interaction.options.getUser('kullanici');
  const userId = user?.id ?? null;
  const requestedPage = interaction.options.getInteger('sayfa') || 1;

  await deferEphemeral(interaction);

  const first = ctx.services.audit.list({
    guildId,
    type,
    userId,
    limit: PAGE_SIZE,
    offset: 0,
  });
  const pages = Math.max(1, Math.ceil(first.total / PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), pages);
  const { rows, total } =
    page === 1
      ? first
      : ctx.services.audit.list({
          guildId,
          type,
          userId,
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
        });

  const lines = rows.map((row) => {
    const actor = row.actor_id ? `<@${row.actor_id}>` : 'sistem';
    const target = row.target_id ? ` → <@${row.target_id}>` : '';
    const when = `<t:${Math.floor(row.created_at / 1000)}:f>`;
    const details = row.details ? `\n${truncate(row.details, 120)}` : '';
    return `**#${row.id}** • \`${row.type}\` • ${actor}${target} • ${when}${details}`;
  });

  const filterParts = [];
  if (type) filterParts.push(`tür=${type}`);
  if (userId) filterParts.push(`kullanıcı=<@${userId}>`);
  const filterNote = filterParts.length > 0 ? ` • Filtre: ${filterParts.join(', ')}` : '';

  const embed = baseEmbed({
    variant: 'info',
    title: '📜 Denetim Günlüğü',
    description: lines.length > 0 ? lines.join('\n') : 'Kayıt bulunamadı.',
    footer: `Sayfa ${page}/${pages} • Toplam ${total} kayıt${filterNote}`,
  });

  await interaction.editReply({ embeds: [embed] });
}
