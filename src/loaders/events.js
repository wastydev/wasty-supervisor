import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function loadEvents(dir) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  const events = [];
  for (const file of files) {
    const mod = await import(pathToFileURL(path.join(dir, file)).href);
    const def = mod.default;
    if (!def || !def.name || !def.execute) {
      throw new Error(`Event dosyası default { name, once, execute } dışa aktarmalı: ${file}`);
    }
    events.push(def);
  }
  return events;
}
