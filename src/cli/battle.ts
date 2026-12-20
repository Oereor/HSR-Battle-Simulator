import { readFileSync } from 'node:fs';
import { assemble, type BattleConfiguration } from '../battle/assemble.js';
import { exportPortableReplay, parsePortableReplay, restorePortableReplay, portableReplayLimits } from '../battle/portable-replay.js';
import { runSolverCommand } from './solve.js';

async function main(args: readonly string[]) {
  const [command, filename] = args;
  if (command === 'solve') return runSolverCommand(args.slice(1));
  if (args.length !== 2 || !filename || (command !== 'start' && command !== 'verify'))
    throw new Error('Usage: pnpm battle <start|verify> <configuration-or-replay.json> or pnpm battle solve <configuration.json> --out <directory>');
  const bytes = readFileSync(filename);
  if (bytes.byteLength > portableReplayLimits.bytes) throw new Error('Input file exceeds Replay size limit');
  if (command === 'verify') {
    const session = restorePortableReplay(parsePortableReplay(bytes.toString('utf8')));
    process.stdout.write(JSON.stringify({ verified: true, result: session.runtime.nodeResult(), replay: exportPortableReplay(session) }) + '\n');
    return;
  }
  const result = assemble(JSON.parse(bytes.toString('utf8')) as BattleConfiguration);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  result.value.runtime.advance();
  process.stdout.write(JSON.stringify(exportPortableReplay(result.value)) + '\n');
}

try { await main(process.argv.slice(2)); }
catch (error) {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + '\n');
  process.exitCode = 1;
}
