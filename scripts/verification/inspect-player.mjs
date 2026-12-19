// Read-only, local verification. Neither filenames nor account metadata are printed.
import { readFile } from 'node:fs/promises';
import { importLocal, instantiateCharacter, resolveCharacter, supportStatus } from '../../dist/headless/index.js';

const files = process.argv.slice(2);
if (!files.length) throw new Error('Usage: node scripts/inspect-player.mjs <local.json> ...');
for (const [index, file] of files.entries()) {
  let raw;
  try { raw = JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')); }
  catch { console.error(index + 1, 'unreadable JSON'); process.exitCode = 1; continue; }
  const book = importLocal(raw);
  if (!book.ok) { console.error(index + 1, book.diagnostics); process.exitCode = 1; continue; }
  const { worldLevel, entries } = book.value;
  const rows = entries.map(entry => {
    const resolved = entry.ok ? resolveCharacter(entry.value, worldLevel) : entry;
    const instance = entry.ok ? instantiateCharacter(entry.value, 1, worldLevel) : entry;
    return { imported: entry.ok, resolved: resolved.ok, instantiated: instance.ok,
      status: supportStatus(instance.diagnostics), codes: instance.diagnostics.map(d => d.code) };
  });
  console.log(JSON.stringify({ sample: index + 1, rows }));
}
