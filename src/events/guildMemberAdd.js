export default {
  name: 'guildMemberAdd',
  once: false,
  async execute(client, ctx, member) {
    if (!member.guild || member.guild.id !== ctx.config.guild.id) return;
    try {
      await ctx.services.invite.handleMemberAdd(member);
    } catch (err) {
      ctx.logger.error('guildMemberAdd hatası:', err);
    }
  },
};
