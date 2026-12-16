export default {
  name: 'inviteDelete',
  once: false,
  async execute(client, ctx, invite) {
    if (!invite.guild || invite.guild.id !== ctx.config.guild.id) return;
    ctx.services.invite.handleInviteDelete(invite);
  },
};
