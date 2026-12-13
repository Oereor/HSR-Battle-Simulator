// Execute the existing extractor in check-only mode. Report paths, never account values.
import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
const file = new URL('../extract-wave-one.mjs', import.meta.url);
const code = await readFile(file, 'utf8');
assert(process.argv.includes('--check'));
const start = code.indexOf('if (args.check)');
assert(start > 0 && !code.slice(0, start).includes('await writeFile('));
function compare(a, b, path = '') {
  if (a === b) return [];
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return [path];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => compare(a[k], b[k], path + '/' + k));
}
const diagnostic = code.slice(0, start).replaceAll('import.meta.url', JSON.stringify(file.href)) +
  `const existing = await readFile(outputPath, 'utf8');
  const differences = (${compare})(JSON.parse(existing), JSON.parse(output));
  console.log(differences.length, differences.slice(0, 30));
  const locked = JSON.parse(existing);
  payload.provenance.databaseCommit = locked.provenance.databaseCommit;
  console.log('equal after replacing only databaseCommit in memory', JSON.stringify(payload,null,2)+'\\n' === existing);`;
await import('data:text/javascript;base64,' + Buffer.from(diagnostic).toString('base64'));
