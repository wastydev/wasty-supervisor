import { EmbedBuilder } from 'discord.js';

// Supervisor görsel kimliği: tüm embed'ler bu paleti ve marka footer'ını kullanır.
export const COLORS = {
  primary: 0x5865f2,
  accent: 0x7c5cff,
  success: 0x57f287,
  warning: 0xfee75c,
  danger: 0xed4245,
  info: 0x5865f2,
  neutral: 0x99aab5,
};

export const BRAND = 'Supervisor';
export const MAX_TITLE = 256;
export const MAX_DESCRIPTION = 4096;
export const MAX_FIELD_NAME = 256;
export const MAX_FIELD_VALUE = 1024;
export const MAX_FOOTER = 2048;

const VARIANT_COLORS = {
  primary: COLORS.primary,
  accent: COLORS.accent,
  success: COLORS.success,
  warning: COLORS.warning,
  danger: COLORS.danger,
  info: COLORS.info,
  neutral: COLORS.neutral,
};

// Metni Discord sınırına sığdırır; sınırı aşarsa son karakteri … olur.
export function truncate(value, max = MAX_FIELD_VALUE) {
  const text = value === null || value === undefined ? '' : String(value);
  if (text.length <= max) return text;
  if (max <= 0) return '';
  if (max === 1) return '…';
  return `${text.slice(0, max - 1)}…`;
}

// Güvenli embed alanı: boş değer — olur, uzun değerler 1024 karaktere kısaltılır.
export function field(name, value, inline = false) {
  const raw =
    value === null || value === undefined || String(value).trim() === '' ? '—' : String(value);
  const safeName = truncate(name || '—', MAX_FIELD_NAME) || '—';
  const safeValue = truncate(raw, MAX_FIELD_VALUE) || '—';
  return { name: safeName, value: safeValue, inline: Boolean(inline) };
}

function brandFooter(text) {
  const label = text === null || text === undefined ? '' : String(text).trim();
  return { text: truncate(label ? `${label} • ${BRAND}` : BRAND, MAX_FOOTER) };
}

export function baseEmbed(options = {}) {
  const color = options.color ?? VARIANT_COLORS[options.variant] ?? COLORS.primary;
  const embed = new EmbedBuilder().setColor(color);

  if (options.timestamp !== false) {
    const timestamp =
      options.timestamp instanceof Date || typeof options.timestamp === 'number'
        ? options.timestamp
        : new Date();
    embed.setTimestamp(timestamp);
  }

  if (options.author) {
    const author = typeof options.author === 'string' ? { name: options.author } : options.author;
    embed.setAuthor({ ...author, name: truncate(author.name || BRAND, MAX_TITLE) });
  }
  if (options.title) embed.setTitle(truncate(options.title, MAX_TITLE));
  if (options.url) embed.setURL(options.url);
  if (options.description) embed.setDescription(truncate(options.description, MAX_DESCRIPTION));

  if (Array.isArray(options.fields) && options.fields.length > 0) {
    embed.addFields(
      options.fields.slice(0, 25).map((f) => ({
        name: truncate(f.name || '—', MAX_FIELD_NAME) || '—',
        value: truncate(f.value || '—', MAX_FIELD_VALUE) || '—',
        inline: Boolean(f.inline),
      })),
    );
  }

  if (options.thumbnail) embed.setThumbnail(options.thumbnail);
  if (options.image) embed.setImage(options.image);

  const footerText = typeof options.footer === 'string' ? options.footer : options.footer?.text;
  embed.setFooter(brandFooter(footerText));

  return embed;
}

function normaliseInput(input, options) {
  if (typeof input === 'string') return { description: input, ...options };
  return { ...(input || {}), ...options };
}

export function successEmbed(input, options = {}) {
  return baseEmbed({
    variant: 'success',
    title: '✅ Başarılı',
    ...normaliseInput(input, options),
  });
}

export function errorEmbed(input, options = {}) {
  return baseEmbed({ variant: 'danger', title: '❌ Hata', ...normaliseInput(input, options) });
}

export function warningEmbed(input, options = {}) {
  return baseEmbed({ variant: 'warning', title: '⚠️ Uyarı', ...normaliseInput(input, options) });
}

export function infoEmbed(input, options = {}) {
  return baseEmbed({ variant: 'info', title: 'ℹ️ Bilgi', ...normaliseInput(input, options) });
}
