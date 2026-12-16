import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function loadCommands(dir) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  const map = new Map();
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(dir, file)).href);
    if (!mod.data || !mod.execute) {
      throw new Error(`Komut dosyası "data" ve "execute" dışa aktarmalı: ${file}`);
    }
    map.set(mod.data.name, mod);
  }
  return map;
}
