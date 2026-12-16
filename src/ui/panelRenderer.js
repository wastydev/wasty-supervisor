import { button, row, SECONDARY, SUCCESS, DANGER } from './components.js';
import { baseEmbed, field } from './embeds.js';

const STATUS_LABEL = {
  seste: '🎙️ Seste',
  sesde_sagir: '🔇 Seste (sağır)',
  izinli: '🟢 İzinli',
  aktif: '⚪ Aktif',
};

function statusText(status) {
  if (STATUS_LABEL[status]) return STATUS_LABEL[status];
  if (status.startsWith('pasif_')) {
    const days = status.split('_')[1];
    return `🔴 Pasif (${days} gün)`;
  }
  return status;
}

// Panel verisini Discord mesaj payload'ına çevirir.
export function render(data) {
  const { rows, total, page, totalPages, counts, event } = data;
  const pageSize = data.pageSize || 10;

  const description =
    rows.length === 0
      ? 'Görüntülenecek yetkili bulunamadı.'
      : rows
          .map((r, i) => {
            const rank = page * pageSize + i + 1;
            return `**${rank}.** <@${r.userId}> — ${statusText(r.status)} — **${r.points}** puan`;
          })
          .join('\n');

  let eventText = 'Aktif etkinlik yok.';
  if (event) {
    const endsAt = new Date(event.ends_at).toLocaleString(
      'tr-TR',
      data.timezone ? { timeZone: data.timezone } : undefined,
    );
    eventText = `**${event.label}** (${event.multiplier}x) — bitiş: ${endsAt}`;
  }

  const embed = baseEmbed({
    variant: 'primary',
    title: '🛡️ Canlı Yetkili Paneli',
    description,
    fields: [
      field(
        '📊 Özet',
        `🛡️ Yetkili: **${counts.staff}** • 🎙️ Seste: **${counts.voice}** • 🟢 İzinli: **${counts.leave}** • 🔴 Pasif: **${counts.passive}**`,
      ),
      field('🎉 Etkinlik', eventText),
    ],
    // Panel handler'ı mevcut sayfayı bu footer'daki "Sayfa x/y" kalıbından okur.
    footer: `Sayfa ${page + 1}/${totalPages} • Toplam ${total} yetkili`,
  });

  const nav = row(
    button('panel:refresh', '🔄 Yenile', SECONDARY),
    button(`panel:page:${page - 1}`, '◀ Önceki', SECONDARY, { disabled: page <= 0 }),
    button(`panel:page:${page + 1}`, 'Sonraki ▶', SECONDARY, { disabled: page + 1 >= totalPages }),
  );

  const eventButtons = [];
  if (event) {
    eventButtons.push(button('panel:stop', '⏹ Etkinliği Bitir', DANGER));
  }
  for (const preset of data.presets || []) {
    eventButtons.push(
      button(`panel:event:${preset.key}`, preset.label, event ? SECONDARY : SUCCESS),
    );
  }

  // Discord bir ActionRow'da en fazla 5 buton kabul eder.
  const rowsArr = [nav];
  for (let i = 0; i < eventButtons.length; i += 5) {
    rowsArr.push(row(...eventButtons.slice(i, i + 5)));
  }

  return { embeds: [embed], components: rowsArr, content: null };
}
