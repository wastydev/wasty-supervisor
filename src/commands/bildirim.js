import { SlashCommandBuilder } from 'discord.js';
import { baseEmbed, field, successEmbed } from '../ui/embeds.js';
import { respond } from '../core/respond.js';

export const data = new SlashCommandBuilder()
  .setName('bildirim')
  .setDescription('DM ve hatırlatıcı bildirim tercihlerinizi yönetir.')
  .addSubcommand((s) =>
    s.setName('durum').setDescription('Mevcut bildirim tercihlerinizi gösterir'),
  )
  .addSubcommand((s) =>
    s
      .setName('ayarla')
      .setDescription('Bildirim tercihlerinizi günceller')
      .addBooleanOption((o) =>
        o.setName('pasiflik').setDescription('Pasiflik uyarı DM’i').setRequired(false),
      )
      .addBooleanOption((o) =>
        o.setName('izin').setDescription('İzin bitiş hatırlatıcısı').setRequired(false),
      ),
  );

function statusFields(prefs) {
  return [
    field('📉 Pasiflik DM', prefs.inactivityDm ? '**Açık**' : '**Kapalı**', true),
    field('📅 İzin Hatırlatıcı', prefs.leaveReminders ? '**Açık**' : '**Kapalı**', true),
  ];
}

export async function execute(interaction, ctx) {
  const sub = interaction.options.getSubcommand();
  const guildId = ctx.config.guild.id;
  const userId = interaction.user.id;

  if (sub === 'ayarla') {
    const pasiflik = interaction.options.getBoolean('pasiflik');
    const izin = interaction.options.getBoolean('izin');
    const patch = {};
    if (pasiflik !== null && pasiflik !== undefined) patch.inactivityDm = pasiflik;
    if (izin !== null && izin !== undefined) patch.leaveReminders = izin;
    const prefs = ctx.services.preferences.set(guildId, userId, patch);

    await respond(interaction, {
      embeds: [
        successEmbed({
          title: '🔔 Bildirim Tercihleri Güncellendi',
          description: 'Tercihleriniz güncellendi.',
          fields: statusFields(prefs),
          footer: `İsteyen: ${interaction.user.username}`,
        }),
      ],
    });
    return;
  }

  const prefs = ctx.services.preferences.get(guildId, userId);
  const embed = baseEmbed({
    variant: 'info',
    title: '🔔 Bildirim Tercihleri',
    description: '`/bildirim ayarla` ile tercihlerinizi değiştirebilirsiniz.',
    fields: statusFields(prefs),
    footer: `İsteyen: ${interaction.user.username}`,
  });
  await respond(interaction, { embeds: [embed] });
}
