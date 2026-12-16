import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Etkileşim (buton/menü/modal) işleyicilerini yükler.
// Her işleyici { id, execute } dışa aktarır; id, customId'nin ilk segmentidir.
export async function loadInteractionHandlers(dir) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  const map = new Map();
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(dir, file)).href);
    if (!mod.id || !mod.execute) {
      throw new Error(`Etkileşim işleyicisi "id" ve "execute" dışa aktarmalı: ${file}`);
    }
    map.set(mod.id, mod.execute);
  }
  return map;
}
