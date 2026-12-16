import { SlashCommandBuilder } from 'discord.js';
import { PermissionError } from '../core/errors.js';
import { button, row, SUCCESS, DANGER } from '../ui/components.js';
import { baseEmbed, field } from '../ui/embeds.js';
import { respond } from '../core/respond.js';
import crypto from 'node:crypto';

export const data = new SlashCommandBuilder()
  .setName('stat-sifirla')
  .setDescription('Kullanıcı veya tüm sunucu verilerini sıfırlar (Yönetici).')
  .addSubcommand((s) =>
    s
      .setName('kullanici')
      .setDescription('Belirli bir kullanıcının verilerini sıfırlar')
      .addUserOption((o) => o.setName('kullanici').setDescription('Kullanıcı').setRequired(true)),
  )
  .addSubcommand((s) => s.setName('sunucu').setDescription('Tüm sunucu verilerini sıfırlar'));

export async function execute(interaction, ctx) {
  const discord = ctx.services.discord;
  if (!(await discord.isAdmin(interaction.user.id))) throw new PermissionError();

  const sub = interaction.options.getSubcommand();
  const nonce = crypto.randomBytes(4).toString('hex');

  let scope = 'guild';
  let targetId = '';
  let label = '⚠️ TÜM SUNUCU verileri sıfırlanacak!';
  if (sub === 'kullanici') {
    scope = 'user';
    targetId = interaction.options.getUser('kullanici', true).id;
    label = `⚠️ <@${targetId}> kullanıcısının verileri sıfırlanacak!`;
  }

  const embed = baseEmbed({
    variant: 'danger',
    title: '⚠️ Veri Sıfırlama Onayı',
    description:
      `${label}\n\n` +
      'Bu işlem geri alınamaz. Puanlar, ses/mesaj/davet/kayıt kayıtları, görevler, ' +
      'seriler ve başarımlar silinir. Rütbe rolleri en alt kademeye çekilir.',
    fields: [
      field('🎯 Kapsam', scope === 'user' ? `<@${targetId}>` : 'Tüm sunucu', true),
      field('🛡️ Onaylayan', `<@${interaction.user.id}>`, true),
    ],
  });

  const confirmId = `reset:confirm:${nonce}:${interaction.user.id}:${scope}:${targetId}`;
  const cancelId = `reset:cancel:${nonce}:${interaction.user.id}`;
  const components = [
    row(button(confirmId, '✅ Onayla', SUCCESS), button(cancelId, '❌ İptal', DANGER)),
  ];

  await respond(interaction, { embeds: [embed], components });
}
