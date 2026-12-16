import { ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';

export function button(customId, label, style = ButtonStyle.Primary, options = {}) {
  const b = new ButtonBuilder().setCustomId(customId).setLabel(label).setStyle(style);
  if (options.emoji) b.setEmoji(options.emoji);
  if (options.disabled) b.setDisabled(true);
  return b;
}

export function row(...components) {
  return new ActionRowBuilder().addComponents(...components);
}

export const PRIMARY = ButtonStyle.Primary;
export const SECONDARY = ButtonStyle.Secondary;
export const SUCCESS = ButtonStyle.Success;
export const DANGER = ButtonStyle.Danger;
