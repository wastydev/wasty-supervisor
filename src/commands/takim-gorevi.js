import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { field, infoEmbed, successEmbed } from '../ui/embeds.js';
import { deferEphemeral, respond } from '../core/respond.js';

const METRIC_CHOICES = [
  { name: 'Puan', value: 'points' },
  { name: 'Ses (dakika)', value: 'voiceMinutes' },
  { name: 'Mesaj', value: 'messages' },
  { name: 'Kayıt', value: 'registrations' },
  { name: 'Davet', value: 'validInvites' },
];

const METRIC_LABELS = {
  points: 'Puan',
  voiceMinutes: 'Ses (dk)',
  messages: 'Mesaj',
  registrations: 'Kayıt',
  validInvites: 'Davet',
};

export const data = new SlashCommandBuilder()
  .setName('takim-gorevi')
  .setDescription('Haftalık takım hedefini başlatır veya durumunu gösterir.')
  .addSubcommand((sub) =>
    sub
      .setName('baslat')
      .setDescription('Bu hafta için takım hedefi başlatır (Yönetici).')
      .addStringOption((o) =>
        o
          .setName('metrik')
          .setDescription('Hedef metriği')
          .setRequired(true)
          .addChoices(...METRIC_CHOICES),
      )
      .addIntegerOption((o) =>
        o.setName('hedef').setDescription('Ulaşılacak hedef').setRequired(true).setMinValue(1),
      )
      .addIntegerOption((o) =>
        o
          .setName('odul')
          .setDescription('Kişi başı ödül puanı')
          .setRequired(false)
          .setMinValue(0)
          .setMaxValue(10000),
      ),
  )
  .addSubcommand((sub) => sub.setName('durum').setDescription('Aktif takım hedefinin ilerlemesi.'));

export async function execute(interaction, ctx) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'baslat') {
    const discord = ctx.services.discord;
    if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

    const metric = interaction.options.getString('metrik');
    const target = interaction.options.getInteger('hedef');
    const reward = interaction.options.getInteger('odul') || 0;

    await deferEphemeral(interaction);

    const goal = ctx.services.teamGoal.start({
      metric,
      target,
      rewardPoints: reward,
      createdBy: interaction.user.id,
      now: Date.now(),
    });

    const embed = successEmbed({
      title: '🎯 Takım Hedefi Başlatıldı',
      description: `Bu haftanın takım hedefi **${METRIC_LABELS[goal.metric] || goal.metric} — ${goal.target}** olarak belirlendi.`,
      fields: [
        field(
          '🎁 Ödül',
          goal.reward_points > 0 ? `+${goal.reward_points} puan / yetkili` : 'Yok',
          true,
        ),
        field('📅 Hafta', goal.period_key, true),
      ],
      footer: 'Takım Hedefi',
    });
    await interaction.editReply({ embeds: [embed] });
    return;
  }

  if (sub === 'durum') {
    const progress = ctx.services.teamGoal.progress(Date.now());
    if (!progress) {
      await respond(interaction, {
        embeds: [infoEmbed('Bu hafta için aktif takım hedefi yok.')],
      });
      return;
    }
    await respond(interaction, { embeds: [ctx.services.teamGoal.renderProgress(progress)] });
  }
}
