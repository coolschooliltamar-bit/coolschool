// Which files of aluma/js the trainer needs: engine.js, auth.js, store.js and everything they import (static or dynamic
// import with a plain './x.js' path). The build copies only these – no Mashov / WhatsApp / UI code goes into the trainer.
// Usage: node engine-files.mjs <aluma/js dir>  → one file name per line
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
export function engineFiles(dir) {
  const seen = new Set(), todo = ['engine.js', 'auth.js', 'store.js'];
  while (todo.length) {
    const f = todo.pop(); if (seen.has(f) || !existsSync(join(dir, f))) continue; seen.add(f);
    for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/(?:from\s*|import\s*\(\s*)['"]\.\/([\w.-]+\.js)['"]/g)) todo.push(m[1]);
  }
  return [...seen].sort();
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop())) console.log(engineFiles(process.argv[2]).join('\n'));
