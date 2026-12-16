import 'dotenv/config';
import config from '../config.js';
import { REST, Routes } from 'discord.js';
import { loadCommands } from '../src/loaders/commands.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const token = process.env.DISCORD_TOKEN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const guildId = process.env.GUILD_ID || config.guild.id;

  if (!token) throw new Error('DISCORD_TOKEN tanımlı değil (.env).');
  if (!clientId) throw new Error('DISCORD_CLIENT_ID tanımlı değil (.env).');
  if (!guildId) throw new Error('GUILD_ID (veya config.guild.id) tanımlı değil.');

  const commands = await loadCommands(path.join(__dirname, '..', 'src', 'commands'));
  const body = [...commands.values()].map((c) => c.data.toJSON());

  const rest = new REST({ version: '10' }).setToken(token);
  console.log(`Komutlar deploy ediliyor (guild: ${guildId})...`);

  const data = await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body });
  console.log(`✅ ${data.length} komut başarıyla yüklendi.`);
}

main().catch((err) => {
  console.error('Deploy hatası:', err);
  process.exit(1);
});
