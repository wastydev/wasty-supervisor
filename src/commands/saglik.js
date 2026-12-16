import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, field } from '../ui/embeds.js';
import { deferEphemeral } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('saglik')
  .setDescription('Bot sağlık durumunu gösterir (Yönetici).');

function formatUptime(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const parts = [];
  if (hours > 0) parts.push(`${hours}s`);
  if (minutes > 0) parts.push(`${minutes}dk`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}sn`);
  return parts.join(' ');
}

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const guildId = ctx.config.guild.id;
  await deferEphemeral(interaction);

  const db = ctx.services.db;
  const sqliteVersion = db.prepare('SELECT sqlite_version() AS v').get().v;
  const pageCount = db.pragma('page_count', { simple: true });
  const pageSize = db.pragma('page_size', { simple: true });
  const sizeKb = Math.max(1, Math.round((pageCount * pageSize) / 1024));
  const journalMode = db.pragma('journal_mode', { simple: true });
  const migrations = db.prepare('SELECT COUNT(*) AS count FROM schema_migrations').get().count;

  const runs = db
    .prepare('SELECT run_key, ran_at FROM scheduler_runs ORDER BY ran_at DESC LIMIT 3')
    .all();
  const schedulerText =
    runs.length > 0
      ? runs.map((run) => `**${run.run_key}** • <t:${Math.floor(run.ran_at / 1000)}:R>`).join('\n')
      : 'Henüz çalışmadı (kayıt yok).';

  const pendingPromotions = db
    .prepare("SELECT COUNT(*) AS count FROM promotions WHERE guild_id = ? AND status = 'pending'")
    .get(guildId).count;
  const pendingExternal = db
    .prepare(
      'SELECT COUNT(*) AS count FROM external_registrations WHERE guild_id = ? AND processed = 0',
    )
    .get(guildId).count;
  const rejected = db
    .prepare(
      "SELECT COUNT(*) AS count FROM audit_log WHERE guild_id = ? AND type = 'external_registration_rejected'",
    )
    .get(guildId).count;

  const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);

  const embed = baseEmbed({
    variant: 'info',
    title: '🩺 Supervisor Sağlık Raporu',
    fields: [
      field(
        '⏱️ Süreç',
        `Çalışma: ${formatUptime(process.uptime())} • RAM: ${rssMb} MB • Node ${process.version}`,
      ),
      field(
        '💾 Veritabanı',
        `Boyut: ${sizeKb} KB • WAL: ${journalMode} • SQLite ${sqliteVersion} • Migration: ${migrations}`,
      ),
      field('⏳ Zamanlayıcı', schedulerText),
      field('📌 Terfiler', `Bekleyen: ${pendingPromotions}`),
      field('📥 Harici Kayıt Kuyruğu', `İşlenmemiş: ${pendingExternal} • Reddedilen: ${rejected}`),
    ],
    footer: 'Sağlık Raporu',
  });

  await interaction.editReply({ embeds: [embed] });
}
