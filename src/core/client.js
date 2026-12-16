import { Client, GatewayIntentBits } from 'discord.js';

// discord.js Client oluşturur. Intent'ler ihtiyaç duyulan özelliklere göre kurulur.
export function createClient(config) {
  const intents = [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildInvites,
  ];

  // Kayıt log kanalı ayrıştırıcısı aktifse mesaj içeriğine erişim gerekir.
  if (config.xp?.register?.logParser?.enabled) {
    intents.push(GatewayIntentBits.MessageContent);
  }

  // Log kanalındaki eski/partial mesajların da ayrıştırılabilmesi için.
  if (config.xp?.register?.audit?.enabled) {
    intents.push(GatewayIntentBits.GuildModeration);
  }

  return new Client({ intents });
}
