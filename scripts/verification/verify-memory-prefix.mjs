// Run after compare-phase-five-rules.mjs. Never change the recorded identity or inputs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { advanceSolver, applySolverAction } from '../../dist/headless/battle/solver-driver.js';
import { BattleRuntime, parsePortableReplay, restorePortableReplay, exportPortableReplay, solveBattle } from '../../dist/headless/index.js';

const read = async path => parsePortableReplay(await readFile(path, 'utf8'));
const historical = await read(process.argv[2] ?? 'dist/phase5-1/final-boundaries/replay.json');
const current = await read(process.argv[3] ?? 'dist/phase73-final/reapplied-replay.json');
assert.throws(() => restorePortableReplay(historical), /identity/);
const restored = restorePortableReplay(current);
assert.deepEqual(JSON.parse(JSON.stringify(exportPortableReplay(restored))), current);
const options = { strategy: 'frontier', targetCycle: 0, budget: { branches: 12, depth: 12, ms: 60000 } };
const first = solveBattle(current.configuration, options);
assert.ok(first.prefixes.length > 0, first.diagnostic ?? JSON.stringify(first.progress));
const saved = JSON.stringify(first.prefixes);
const prefixes = JSON.parse(saved);
for (const { replay, alternative } of prefixes) {
  const branch = BattleRuntime.replay(restored.definition, replay, { checkpoints: false });
  const next = advanceSolver(branch);
  assert.equal(next.kind, 'decision');
  assert.deepEqual(JSON.parse(JSON.stringify(next.context)), alternative.context);
  const action = next.actions.find(item => JSON.stringify(item) === JSON.stringify(alternative.action));
  assert.ok(action, 'saved alternative must still be legal');
  applySolverAction(branch, action);
  assert.deepEqual(JSON.parse(JSON.stringify(exportPortableReplay(restored))), current);
}
const resumed = solveBattle(current.configuration, {
  ...options, budget: { ...options.budget, branches: 18 }, seedPrefixes: prefixes,
});
assert.ok(resumed.progress.branches > options.budget.depth, resumed.diagnostic);
for (const result of [first, resumed]) {
  assert.equal(result.status, 'budget', result.diagnostic);
  assert.ok(result.progress.branches > 0);
}
assert.equal(JSON.stringify(first.prefixes), saved);
console.log(JSON.stringify({ engine: current.identity.engine, strictInputs: current.inputs.length,
  prefixes: first.prefixes.length, first: first.progress, resumed: resumed.progress }, null, 2));
