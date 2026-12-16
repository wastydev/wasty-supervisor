function snapshot(state) {
  if (!state) {
    return {
      channelId: null,
      categoryId: null,
      selfDeaf: false,
      serverDeaf: false,
      selfMute: false,
      deaf: false,
    };
  }
  return {
    channelId: state.channel ? state.channel.id : null,
    categoryId: state.channel && state.channel.parentId ? state.channel.parentId : null,
    selfDeaf: !!state.selfDeaf,
    serverDeaf: !!state.serverDeaf,
    selfMute: !!state.selfMute,
    deaf: !!state.deaf,
  };
}

export default {
  name: 'voiceStateUpdate',
  once: false,
  async execute(client, ctx, oldState, newState) {
    const guildId = newState.guild?.id || oldState.guild?.id;
    if (!guildId || guildId !== ctx.config.guild.id) return;

    const userId = newState.id || oldState.id;
    if (!userId || userId === client.user.id) return;

    // Yalnızca yetkilileri takip et.
    if (!(await ctx.services.discord.isStaffUserId(userId))) return;

    ctx.services.voice.onStateUpdate(guildId, userId, snapshot(oldState), snapshot(newState));
  },
};
