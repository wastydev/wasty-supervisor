import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { baseEmbed, truncate } from '../ui/embeds.js';
import { respond } from '../core/respond.js';

const PAGE_SIZE = 8;

const CATEGORY_CHOICES = [
  { name: 'Ses', value: 'voice' },
  { name: 'Mesaj', value: 'message' },
  { name: 'Davet', value: 'invite' },
  { name: 'Kayıt', value: 'register' },
  { name: 'Görev', value: 'quest' },
  { name: 'Seri', value: 'streak' },
  { name: 'Başarım', value: 'achievement' },
  { name: 'Manuel Bonus', value: 'manual_bonus' },
  { name: 'Manuel Ceza', value: 'manual_penalty' },
  { name: 'Manuel Geri Alma', value: 'manual_reversal' },
];

export const data = new SlashCommandBuilder()
  .setName('puan-gecmis')
  .setDescription('Bir yetkilinin puan hareketlerini gösterir.')
  .addUserOption((o) =>
    o.setName('kullanici').setDescription('Yetkili (boşsa kendiniz)').setRequired(false),
  )
  .addStringOption((o) =>
    o
      .setName('kategori')
      .setDescription('Kategoriye göre filtrele')
      .setRequired(false)
      .addChoices(...CATEGORY_CHOICES),
  )
  .addIntegerOption((o) =>
    o.setName('sayfa').setDescription('Sayfa').setMinValue(1).setRequired(false),
  );

export async function execute(interaction, ctx) {
  const target = interaction.options.getUser('kullanici') || interaction.user;
  if (
    target.id !== interaction.user.id &&
    !(await ctx.services.discord.isAdmin(interaction.user.id))
  ) {
    throw new PermissionError();
  }

  const category = interaction.options.getString('kategori') || null;
  const page = interaction.options.getInteger('sayfa') || 1;

  const history = ctx.services.xp.ledgerHistory({
    guildId: ctx.config.guild.id,
    userId: target.id,
    category,
    page,
    limit: PAGE_SIZE,
  });

  const lines = history.rows.map((row) => {
    const sign = row.amount > 0 ? '+' : '';
    const reason = row.reason ? truncate(row.reason, 60) : 'Sebep yok';
    return `**#${row.id}** • \`${sign}${row.amount}\` • \`${row.category}\` • ${reason} • <t:${Math.floor(row.created_at / 1000)}:R>`;
  });

  const filterNote = category ? ` • Kategori: ${category}` : '';
  const embed = baseEmbed({
    variant: 'info',
    title: `📒 Puan Geçmişi — <@${target.id}>`,
    description: lines.length > 0 ? lines.join('\n') : 'Kayıt bulunamadı.',
    footer: `Sayfa ${history.page}/${history.pages} • Toplam ${history.total} kayıt${filterNote}`,
  });

  await respond(interaction, { embeds: [embed] });
}
