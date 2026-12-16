export default {
  name: 'guildMemberUpdate',
  once: false,
  async execute(client, ctx, oldMember, newMember) {
    if (!newMember.guild || newMember.guild.id !== ctx.config.guild.id) return;
    try {
      // Audit Log yedek kayıt yöntemi (logParser birincildir).
      await ctx.services.registration.handleMemberUpdate(oldMember, newMember);
    } catch (err) {
      ctx.logger.error('guildMemberUpdate hatası:', err);
    }
  },
};
