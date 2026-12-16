// Etkileşim yanıtlarını güvenli ve tek biçimde yönetir:
// yeni etkileşim -> reply, deferred -> editReply, yanıtlanmış -> followUp.

export async function deferEphemeral(interaction) {
  if (!interaction || interaction.deferred || interaction.replied) return false;
  await interaction.deferReply({ ephemeral: true });
  return true;
}

export async function respond(interaction, payload = {}) {
  const ephemeral = payload.ephemeral !== undefined ? payload.ephemeral : true;
  const body = { ...payload, ephemeral };

  if (interaction.deferred && !interaction.replied) {
    const editBody = { ...body };
    delete editBody.ephemeral;
    return interaction.editReply(editBody);
  }
  if (interaction.replied) return interaction.followUp(body);
  return interaction.reply(body);
}
