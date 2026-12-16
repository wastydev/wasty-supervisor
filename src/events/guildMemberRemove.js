export default {
  name: 'guildMemberRemove',
  once: false,
  async execute(client, ctx, member) {
    if (!member.guild || member.guild.id !== ctx.config.guild.id) return;
    try {
      await ctx.services.invite.handleMemberRemove(member);
    } catch (err) {
      ctx.logger.error('guildMemberRemove hatası:', err);
    }
  },
};
