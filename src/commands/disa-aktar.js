import { SlashCommandBuilder, AttachmentBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, field } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';
import { periodRange } from '../core/time.js';
import { toCsv } from '../core/csv.js';

const PERIOD_CHOICES = [
  { name: 'Tüm Zamanlar', value: 'all' },
  { name: 'Haftalık', value: 'weekly' },
  { name: 'Günlük', value: 'daily' },
];

const PERIOD_LABEL = { all: 'Tüm Zamanlar', weekly: 'Haftalık', daily: 'Günlük' };
const PERIOD_FILE = { all: 'tum-zamanlar', weekly: 'haftalik', daily: 'gunluk' };

export const data = new SlashCommandBuilder()
  .setName('disa-aktar')
  .setDescription('Yetkili istatistiklerini CSV olarak dışa aktarır (Yönetici).')
  .addStringOption((o) =>
    o
      .setName('donem')
      .setDescription('Zaman aralığı')
      .setRequired(false)
      .addChoices(...PERIOD_CHOICES),
  );

/**
 * Yetkili istatistiklerini CSV metnine dönüştürür.
 * @param {object} ctx
 * @param {string[]} staffIds
 * @param {{start?:number,end?:number}} [range]
 * @returns {string}
 */
export function buildStaffCsv(ctx, staffIds, { start = 0, end = Number.MAX_SAFE_INTEGER } = {}) {
  const guildId = ctx.config.guild.id;
  const stats = ctx.services.stats;

  const rows = staffIds.map((userId) => {
    const bd = stats.breakdown(guildId, userId, start, end);
    const voiceMinutes = Math.round(stats.voiceSeconds(guildId, userId, start, end) / 60);
    const messages = stats.messageCount(guildId, userId, start, end);
    const validInvites = stats.validInvitesInPeriod(guildId, userId, start, end);
    const registrations = stats.registerCount(guildId, userId, start, end);
    return [userId, bd.total, voiceMinutes, messages, validInvites, registrations];
  });

  rows.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return toCsv(
    ['user_id', 'points', 'voice_minutes', 'messages', 'valid_invites', 'registrations'],
    rows,
  );
}

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const requested = interaction.options.getString('donem') || 'all';
  const period = ['all', 'weekly', 'daily'].includes(requested) ? requested : 'all';
  const range = periodRange(period, Date.now(), ctx.config.timezone);
  const staffIds = [...((await discord.staffUserIds()) || [])];
  const csv = buildStaffCsv(ctx, staffIds, range);

  await deferEphemeral(interaction);

  const file = new AttachmentBuilder(Buffer.from(csv, 'utf8'), {
    name: `yetkililer-${PERIOD_FILE[period]}.csv`,
  });
  const embed = baseEmbed({
    variant: 'success',
    title: '📤 Veri Dışa Aktarıldı',
    description: `${staffIds.length} yetkili için istatistikler CSV olarak hazırlandı.`,
    fields: [field('📅 Dönem', PERIOD_LABEL[period], true)],
    footer: 'CSV dışa aktarma',
  });

  await interaction.editReply({ embeds: [embed], files: [file] });
}
