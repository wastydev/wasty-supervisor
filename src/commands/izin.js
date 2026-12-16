import { SlashCommandBuilder } from 'discord.js';
import { PermissionError, ValidationError } from '../core/errors.js';
import { wallClockToUtc } from '../core/time.js';
import { button, row, SUCCESS, DANGER } from '../ui/components.js';
import { baseEmbed, field, infoEmbed, successEmbed, warningEmbed } from '../ui/embeds.js';
import { deferEphemeral, respond } from '../core/respond.js';

const DAY_MS = 86400000;

function isValidYmd(y, mo, d) {
  if (!Number.isInteger(y) || !Number.isInteger(mo) || !Number.isInteger(d)) return false;
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function parseDate(input) {
  if (!input || typeof input !== 'string') return null;
  const value = input.trim();
  let m = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const y = +m[1];
    const mo = +m[2];
    const d = +m[3];
    return isValidYmd(y, mo, d) ? { y, mo, d } : null;
  }
  m = value.match(/^(\d{2})[.\-/](\d{2})[.\-/](\d{4})$/);
  if (m) {
    const d = +m[1];
    const mo = +m[2];
    const y = +m[3];
    return isValidYmd(y, mo, d) ? { y, mo, d } : null;
  }
  return null;
}

function formatDay(ms, tz) {
  return new Date(ms).toLocaleDateString('tr-TR', { timeZone: tz });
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
      .addStringOption((o) =>
        o.setName('sebep').setDescription('Sebep').setRequired(false).setMaxLength(300),
      ),
  )
  .addSubcommand((s) => s.setName('durum').setDescription('Mevcut izin durumunuzu gösterir'))
  .addSubcommand((s) => s.setName('iptal').setDescription('Bekleyen/aktif izninizi iptal eder'))
  .addSubcommand((s) =>
    s.setName('bekleyen').setDescription('Bekleyen talepleri listeler (Yönetici)'),
  )
  .addSubcommand((s) =>
    s.setName('rapor').setDescription('Açık izinleri ve kota özetini listeler (Yönetici)'),
  );

export async function execute(interaction, ctx) {
  const sub = interaction.options.getSubcommand();
  const discord = ctx.services.discord;
  const guildId = ctx.config.guild.id;
  const tz = ctx.config.timezone;

  if (!ctx.config.leave?.enabled) {
    return respond(interaction, { embeds: [warningEmbed('İzin modülü şu anda kapalı.')] });
  }

  if (sub === 'talep') {
    if (!(await discord.isStaffUserId(interaction.user.id))) {
      throw new PermissionError('Yalnızca yetkililer izin talebi oluşturabilir.');
    }
    const startDate = parseDate(interaction.options.getString('baslangic', true));
    const endDate = parseDate(interaction.options.getString('bitis', true));
    if (!startDate || !endDate) {
      throw new ValidationError('Tarih formatı geçersiz (GG.AA.YYYY kullanın).');
    }

    const startAt = wallClockToUtc(startDate.y, startDate.mo, startDate.d, 0, 0, 0, tz);
    const endAt = wallClockToUtc(endDate.y, endDate.mo, endDate.d, 0, 0, 0, tz) + DAY_MS;
    const rawReason = interaction.options.getString('sebep');
    const reason = rawReason ? rawReason.trim() : '';
    if (reason.length > 300) throw new ValidationError('Sebep en fazla 300 karakter olabilir.');

    await deferEphemeral(interaction);
    const req = ctx.services.leave.request(
      guildId,
      interaction.user.id,
      startAt,
      endAt,
      reason || null,
    );

    const channelId = ctx.config.channels.leaveLog;
    if (channelId) {
      const embed = baseEmbed({
        variant: 'info',
        title: '📅 İzin Talebi',
        fields: [
          field('👤 Yetkili', `<@${interaction.user.id}>`, true),
          field('🆔 Talep', `#${req.id}`, true),
          field('📅 Başlangıç', formatDay(startAt, tz), true),
          field('📅 Bitiş', formatDay(endAt - DAY_MS, tz), true),
          field('📝 Sebep', reason || '—'),
        ],
      });
      const components = [
        row(
          button(`leave:approve:${req.id}`, '✅ Onayla', SUCCESS),
          button(`leave:reject:${req.id}`, '❌ Reddet', DANGER),
        ),
      ];
      await discord.sendMessage(channelId, { embeds: [embed], components });
    }

    return interaction.editReply({
      embeds: [
        successEmbed(`✅ İzin talebiniz oluşturuldu ve yönetime iletildi. (Talep #${req.id})`),
      ],
    });
  }

  if (sub === 'durum') {
    const current = ctx.services.leave.currentLeave(guildId, interaction.user.id);
    if (!current) {
      return respond(interaction, {
        embeds: [infoEmbed('Aktif veya bekleyen izniniz bulunmuyor.')],
      });
    }
    const statusLabel =
      { pending: 'Beklemede', approved: 'Onaylandı', active: 'Aktif' }[current.status] ||
      current.status;
    const statusFields = [
      field('📅 Başlangıç', formatDay(current.start_at, tz), true),
      field('📅 Bitiş', formatDay(current.end_at - DAY_MS, tz), true),
      field('📝 Sebep', current.reason || '—'),
    ];
    const quota = ctx.services.leave.quotaStatus(guildId, interaction.user.id) || {};
    if (quota.quota > 0) {
      statusFields.push(
        field(
          '📊 Yıllık Kota',
          `${quota.used}/${quota.quota} gün kullanıldı • Kalan ${quota.remaining} gün`,
          true,
        ),
      );
    }
    const embed = baseEmbed({
      variant: 'info',
      title: '📅 İzin Durumu',
      description: `Durum: **${statusLabel}**`,
      fields: statusFields,
    });
    return respond(interaction, { embeds: [embed] });
  }

  if (sub === 'iptal') {
    const current = ctx.services.leave.currentLeave(guildId, interaction.user.id);
    if (!current) {
      return respond(interaction, { embeds: [infoEmbed('İptal edilecek izniniz bulunmuyor.')] });
    }
    await ctx.services.leave.cancel(guildId, current.id, interaction.user.id);
    return respond(interaction, { embeds: [successEmbed('✅ İzniniz iptal edildi.')] });
  }

  if (sub === 'bekleyen') {
    if (!(await discord.isManager(interaction.user.id))) throw new PermissionError();
    const pending = ctx.services.leave.listPending(guildId);
    const lines = pending.length
      ? pending
          .map(
            (r) =>
              `**#${r.id}** — <@${r.user_id}> — ${formatDay(r.start_at, tz)} → ${formatDay(
                r.end_at - DAY_MS,
                tz,
              )}`,
          )
          .join('\n')
      : 'Bekleyen talep yok.';
    const embed = baseEmbed({
      variant: 'info',
      title: '📋 Bekleyen İzinler',
      description: lines,
      footer: `Toplam ${pending.length} talep`,
    });
    return respond(interaction, { embeds: [embed] });
  }

  if (sub === 'rapor') {
    if (!(await discord.isManager(interaction.user.id))) throw new PermissionError();
    const open = ctx.services.leave.listOpen(guildId, 25);
    const labels = { pending: 'Beklemede', approved: 'Onaylandı', active: 'Aktif' };
    const lines = open.length
      ? open
          .map(
            (r) =>
              `**#${r.id}** • <@${r.user_id}> • ${labels[r.status] || r.status} • ${formatDay(
                r.start_at,
                tz,
              )} → ${formatDay(r.end_at - DAY_MS, tz)}`,
          )
          .join('\n')
      : 'Açık izin kaydı yok.';
    const embed = baseEmbed({
      variant: 'info',
      title: '📅 İzin Raporu',
      description: lines,
      footer: `Toplam ${open.length} kayıt`,
    });
    return respond(interaction, { embeds: [embed] });
  }
}
