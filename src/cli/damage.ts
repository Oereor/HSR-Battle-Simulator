import { readFileSync } from 'node:fs';
import { assertDamageRequest, calculateDamage, assertBreakDamageRequest, calculateBreakDamage,
  assertSuperBreakDamageRequest, calculateSuperBreakDamage, assertElationDamageRequest, calculateElationDamage } from '../index.js';

function calculate(request: unknown) {
  if (request && typeof request === 'object' && 'kind' in request) {
    if (request.kind === 'super-break') {
      assertSuperBreakDamageRequest(request);
      return calculateSuperBreakDamage(request);
    }
    if (request.kind === 'elation') {
      assertElationDamageRequest(request);
      return calculateElationDamage(request);
    }
    if (request.kind === 'direct' || request.kind === 'entanglement' || request.kind === 'frozen' ||
      request.kind === 'dot' && 'maxToughness' in request) {
      assertBreakDamageRequest(request);
      return calculateBreakDamage(request);
    }
  }
  assertDamageRequest(request);
  return calculateDamage(request);
}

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
  process.stdout.write(JSON.stringify(calculate(request), null, 2) + '\n');
}

try {
  main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
