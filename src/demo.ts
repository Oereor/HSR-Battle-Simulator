import { AdapterError, SourceDocument } from './adapter.js';
import { compileBattlePack } from './battle-adapter.js';
import { BattleError } from './runtime.js';
import { BattleEngine } from './engine.js';
import { runSyntheticBattle } from './synthetic.js';

function run(args: readonly string[]) {
  if (args[0] !== '--pack') {
    const seed = Number(args[0] ?? 41);
    return { seed, ...runSyntheticBattle({ seed }) };
  }
  const file = args[1];
  if (!file) throw new Error('Usage: battle --pack <relative JSON path> [seed] [revision]');
  const seed = Number(args[2] ?? 41);
  const revision = args[3] ?? 'authored-v1';
  const pack = compileBattlePack(SourceDocument.load(process.cwd(), file, revision).at(), { namespace: ['pack'] });
  const engine = new BattleEngine(pack.config, { seed });
  const result = engine.run((_state, actor) => {
    const input = engine.legalActions(actor)[0]?.inputs[0];
    if (!input) throw new Error('No selectable input for ' + actor);
    return input;
  });
  return { seed, result, state: engine.snapshot(), trace: engine.trace(), sources: pack.records };
}

try {
  const battle = run(process.argv.slice(2));
  process.stdout.write(JSON.stringify(battle, null, 2) + '\n');
  if (battle.result.kind !== 'finished') process.exitCode = 1;
} catch (error) {
  const data = error instanceof AdapterError || error instanceof BattleError ? error.diagnostic : { message: String(error) };
  process.stderr.write(JSON.stringify(data) + '\n');
  process.exitCode = 1;
}
