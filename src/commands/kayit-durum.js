import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, field } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('kayit-durum')
  .setDescription('Kayıt entegrasyonunun kuyruk, ret ve son kayıt durumunu gösterir (Yönetici).');

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  const db = ctx.services.db;

  await deferEphemeral(interaction);

  const pending = db
    .prepare(
      'SELECT COUNT(*) AS count FROM external_registrations WHERE guild_id = ? AND processed = 0',
    )
    .get(guildId).count;
  const processed = db
    .prepare(
      'SELECT COUNT(*) AS count FROM external_registrations WHERE guild_id = ? AND processed = 1',
    )
    .get(guildId).count;

  const rejectedRows = db
    .prepare(
      "SELECT details FROM audit_log WHERE guild_id = ? AND type = 'external_registration_rejected'",
    )
    .all(guildId);
  const reasons = new Map();
  for (const row of rejectedRows) {
    let reason = 'unknown';
    try {
      const parsed = JSON.parse(row.details || '{}');
      if (parsed && parsed.reason) reason = String(parsed.reason);
    } catch {
      /* bozuk detay: unknown say */
    }
    reasons.set(reason, (reasons.get(reason) || 0) + 1);
  }
  const reasonText =
    reasons.size > 0
      ? [...reasons.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([reason, count]) => `${reason}: ${count}`)
          .join('\n')
      : 'Red kaydı yok.';

  const registrations = db
    .prepare('SELECT * FROM registrations WHERE guild_id = ? ORDER BY id DESC LIMIT 5')
    .all(guildId);
  const regText =
    registrations.length > 0
      ? registrations
          .map(
            (r) =>
              `**#${r.id}** • <@${r.staff_id}> → <@${r.member_id}> • \`${r.source}\` • <t:${Math.floor(r.created_at / 1000)}:R>`,
          )
          .join('\n')
      : 'Kayıt yok.';

  const sources = db
    .prepare(
      'SELECT source, COUNT(*) AS count FROM registrations WHERE guild_id = ? GROUP BY source ORDER BY count DESC',
    )
    .all(guildId);
  const sourceText =
    sources.length > 0 ? sources.map((s) => `${s.source}: ${s.count}`).join(' • ') : '—';

  const embed = baseEmbed({
    variant: 'info',
    title: '📡 Kayıt Durumu',
    fields: [
      field('📥 Harici Kuyruk', `İşlenmemiş: ${pending} • İşlenmiş: ${processed}`, true),
      field('🚫 Reddedilenler', `${rejectedRows.length} kayıt\n${reasonText}`),
      field('📝 Son Kayıtlar', regText),
      field('📊 Kaynak Dağılımı', sourceText, true),
    ],
    footer: 'Kayıt entegrasyonu',
  });

  await interaction.editReply({ embeds: [embed] });
}
