import { SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { PermissionError, ValidationError } from '../core/errors.js';
import { wallClockToUtc } from '../core/time.js';
import { button, row, SUCCESS, DANGER } from '../ui/components.js';
import { COLORS } from '../ui/embeds.js';

const DAY_MS = 86400000;

function parseDate(input, _tz) {
  if (!input || typeof input !== 'string') return null;
  let m = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { y: +m[1], mo: +m[2], d: +m[3] };
  m = input.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{4})$/);
  if (m) return { y: +m[3], mo: +m[2], d: +m[1] };
  return null;
}

export const data = new SlashCommandBuilder()
  .setName('izin')
  .setDescription('İzin (mazeret) talebi ve yönetimi.')
  .addSubcommand((s) =>
    s
      .setName('talep')
      .setDescription('Yeni izin talebi oluşturur')
      .addStringOption((o) =>
        o.setName('baslangic').setDescription('Başlangıç (GG.AA.YYYY)').setRequired(true),
      )
      .addStringOption((o) =>
        o.setName('bitis').setDescription('Bitiş (GG.AA.YYYY)').setRequired(true),
      )
      .addStringOption((o) => o.setName('sebep').setDescription('Sebep').setRequired(false)),
  )
  .addSubcommand((s) => s.setName('durum').setDescription('Mevcut izin durumunuzu gösterir'))
  .addSubcommand((s) => s.setName('iptal').setDescription('Bekleyen/aktif izninizi iptal eder'))
  .addSubcommand((s) =>
    s.setName('bekleyen').setDescription('Bekleyen talepleri listeler (Yönetici)'),
  );

export async function execute(interaction, ctx) {
  const sub = interaction.options.getSubcommand();
  const discord = ctx.services.discord;
  const guildId = ctx.config.guild.id;
  const tz = ctx.config.timezone;

  if (!ctx.config.leave?.enabled) {
    return interaction.reply({ content: 'İzin modülü şu anda kapalı.', ephemeral: true });
  }

  if (sub === 'talep') {
    if (!(await discord.isStaffUserId(interaction.user.id))) {
      throw new PermissionError('Yalnızca yetkililer izin talebi oluşturabilir.');
    }
    const startDate = parseDate(interaction.options.getString('baslangic', true), tz);
    const endDate = parseDate(interaction.options.getString('bitis', true), tz);
    if (!startDate || !endDate)
      throw new ValidationError('Tarih formatı geçersiz (GG.AA.YYYY kullanın).');

    const startAt = wallClockToUtc(startDate.y, startDate.mo, startDate.d, 0, 0, 0, tz);
    const endAt = wallClockToUtc(endDate.y, endDate.mo, endDate.d, 0, 0, 0, tz) + DAY_MS;
    const reason = interaction.options.getString('sebep');

    const req = ctx.services.leave.request(guildId, interaction.user.id, startAt, endAt, reason);

    const channelId = ctx.config.channels.leaveLog;
    if (channelId) {
      const embed = new EmbedBuilder()
        .setColor(COLORS.info)
        .setTitle('📅 İzin Talebi')
        .addFields(
          { name: 'Yetkili', value: `<@${interaction.user.id}>` },
          { name: 'Başlangıç', value: new Date(startAt).toLocaleDateString('tr-TR') },
          { name: 'Bitiş', value: new Date(endAt - DAY_MS).toLocaleDateString('tr-TR') },
          { name: 'Sebep', value: reason || '—' },
        )
        .setTimestamp(new Date());
      const components = [
        row(
          button(`leave:approve:${req.id}`, 'Onayla', SUCCESS),
          button(`leave:reject:${req.id}`, 'Reddet', DANGER),
        ),
      ];
      await discord.sendMessage(channelId, { embeds: [embed], components });
    }

    return interaction.reply({
      content: '✅ İzin talebiniz oluşturuldu ve yönetime iletildi.',
      ephemeral: true,
    });
  }

  if (sub === 'durum') {
    const current = ctx.services.leave.currentLeave(guildId, interaction.user.id);
    if (!current) {
      return interaction.reply({
        content: 'Aktif veya bekleyen izniniz bulunmuyor.',
        ephemeral: true,
      });
    }
    const statusLabel =
      { pending: 'Beklemede', approved: 'Onaylandı', active: 'Aktif' }[current.status] ||
      current.status;
    return interaction.reply({
      content:
        `📅 **İzin Durumu**\nDurum: **${statusLabel}**\n` +
        `Başlangıç: ${new Date(current.start_at).toLocaleDateString('tr-TR')}\n` +
        `Bitiş: ${new Date(current.end_at - DAY_MS).toLocaleDateString('tr-TR')}\n` +
        `Sebep: ${current.reason || '—'}`,
      ephemeral: true,
    });
  }

  if (sub === 'iptal') {
    const current = ctx.services.leave.currentLeave(guildId, interaction.user.id);
    if (!current) {
      return interaction.reply({ content: 'İptal edilecek izniniz bulunmuyor.', ephemeral: true });
    }
    await ctx.services.leave.cancel(guildId, current.id, interaction.user.id);
    return interaction.reply({ content: '✅ İzniniz iptal edildi.', ephemeral: true });
  }

  if (sub === 'bekleyen') {
    if (!(await discord.isManager(interaction.user.id))) throw new PermissionError();
    const pending = ctx.services.leave.listPending(guildId);
    const lines = pending.length
      ? pending
          .map(
            (r) =>
              `#${r.id} — <@${r.user_id}> — ${new Date(r.start_at).toLocaleDateString('tr-TR')} → ${new Date(
                r.end_at - DAY_MS,
              ).toLocaleDateString('tr-TR')}`,
          )
          .join('\n')
      : 'Bekleyen talep yok.';
    return interaction.reply({ content: `📅 **Bekleyen İzinler**\n${lines}`, ephemeral: true });
  }
}
