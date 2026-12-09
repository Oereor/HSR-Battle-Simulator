import { readFileSync } from 'node:fs';
import { assertDamageRequest, calculateDamage } from '../index.js';

function main(args: readonly string[]): void {
  const [filename] = args;
  if (!filename || args.length !== 1) throw new Error('Usage: pnpm damage <request.json>');

  const content = readFileSync(filename, 'utf8');
  let request: unknown;
  try {
    request = JSON.parse(content);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON in ${filename}: ${detail}`, { cause: error });
  }
  assertDamageRequest(request);
  process.stdout.write(JSON.stringify(calculateDamage(request), null, 2) + '\n');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
