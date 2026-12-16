import { EmbedBuilder } from 'discord.js';

export const COLORS = {
  primary: 0x5865f2,
  success: 0x57f287,
  warning: 0xfee75c,
  danger: 0xed4245,
  info: 0x5865f2,
};

export function baseEmbed(options = {}) {
  const embed = new EmbedBuilder()
    .setColor(options.color ?? COLORS.primary)
    .setTimestamp(new Date());
  if (options.title) embed.setTitle(options.title);
  if (options.description) embed.setDescription(options.description);
  return embed;
}

export function errorEmbed(message) {
  return baseEmbed({ color: COLORS.danger, title: 'Hata', description: message });
}

export function successEmbed(message) {
  return baseEmbed({ color: COLORS.success, title: 'Başarılı', description: message });
}
