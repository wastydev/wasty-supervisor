import { SlashCommandBuilder, AttachmentBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, truncate } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';
import { toCsv } from '../core/csv.js';

/**
 * Denetim kayıtlarını CSV metnine dönüştürür.
 * @param {object[]} rows
 * @returns {string}
 */
export function buildAuditCsv(rows) {
  return toCsv(
    ['id', 'created_at', 'type', 'actor_id', 'target_id', 'details'],
    rows.map((row) => [
      row.id,
      new Date(row.created_at).toISOString(),
      row.type,
      row.actor_id ?? '',
      row.target_id ?? '',
      row.details ?? '',
    ]),
  );
}

const PAGE_SIZE = 5;

const TYPE_CHOICES = [
  { name: 'Manuel Bonus', value: 'manual_bonus' },
  { name: 'Manuel Ceza', value: 'manual_penalty' },
  { name: 'Manuel Geri Alma', value: 'manual_reversal' },
  { name: 'Kullanıcı Sıfırlama', value: 'reset_user' },
  { name: 'Sunucu Sıfırlama', value: 'reset_guild' },
  { name: 'Harici Kayıt Reddi', value: 'external_registration_rejected' },
  { name: 'Terfi Talebi', value: 'promotion_requested' },
  { name: 'Terfi Onayı', value: 'promotion_approved' },
  { name: 'Terfi Reddi', value: 'promotion_rejected' },
  { name: 'Düzeltme Talebi', value: 'correction_requested' },
  { name: 'Düzeltme Onayı', value: 'correction_approved' },
  { name: 'Düzeltme Reddi', value: 'correction_rejected' },
  { name: 'Sezon Kapatma', value: 'season_closed' },
  { name: 'Ledger Onarımı', value: 'ledger_repair' },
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
  )
  .addBooleanOption((o) =>
    o.setName('csv').setDescription('Kayıtları CSV dosyası olarak indir').setRequired(false),
  );

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const type = interaction.options.getString('tur') || null;
  const user = interaction.options.getUser('kullanici');
  const userId = user?.id ?? null;
  const requestedPage = interaction.options.getInteger('sayfa') || 1;
  const asCsv = interaction.options.getBoolean?.('csv') ?? false;

  await deferEphemeral(interaction);

  if (asCsv) {
    const { rows } = ctx.services.audit.list({ guildId, type, userId, limit: 1000, offset: 0 });
    const file = new AttachmentBuilder(Buffer.from(buildAuditCsv(rows), 'utf8'), {
      name: 'denetim.csv',
    });
    const embed = baseEmbed({
      variant: 'info',
      title: '📜 Denetim Günlüğü (CSV)',
      description: `${rows.length} kayıt dışa aktarıldı.`,
      footer: 'CSV dışa aktarma',
    });
    await interaction.editReply({ embeds: [embed], files: [file] });
    return;
  }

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
