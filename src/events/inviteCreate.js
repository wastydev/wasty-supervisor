export default {
  name: 'inviteCreate',
  once: false,
  async execute(client, ctx, invite) {
    if (!invite.guild || invite.guild.id !== ctx.config.guild.id) return;
    ctx.services.invite.handleInviteCreate(invite);
  },
};
