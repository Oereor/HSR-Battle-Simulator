import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { assemble } from '../../dist/headless/index.js';
import { BattleRuntime } from '../../dist/headless/battle/runtime.js';
import { advanceSolver, applySolverAction } from '../../dist/headless/battle/solver-driver.js';

const [path, depths = '8,24,60'] = process.argv.slice(2);
const marks = new Set(depths.split(',').map(Number));
if (!path || !marks.size || [...marks].some(mark => !Number.isSafeInteger(mark) || mark < 1 || mark > 1_000))
  throw new Error('Usage: node scripts/verification/benchmark-solver-driver.mjs <battle-config.json> [8,24,60]');

function time(run) {
  const start = performance.now();
  const value = run();
  return { value, ms: performance.now() - start };
}

function measurePrefix(definition, runtime, depth, decisionMs) {
  const exported = time(() => runtime.exportReplay());
  const snapshot = time(() => runtime.snapshot());
  const trace = time(() => runtime.history());
  const checkpoints = time(() => runtime.inspectionCheckpoints());
  const prefix = exported.value;
  const retained = time(() => BattleRuntime.replay(definition, prefix));
  const lean = time(() => BattleRuntime.replay(definition, prefix, { checkpoints: false }));
  assert.deepEqual(retained.value.snapshot(), snapshot.value);
  assert.deepEqual(lean.value.snapshot(), snapshot.value);
  assert.deepEqual(lean.value.history(), trace.value);
  assert.deepEqual(lean.value.exportReplay(), prefix);
  return {
    depth, ticks: prefix.end, inputs: prefix.inputs.length, traceEntries: trace.value.length, checkpoints: checkpoints.value.length,
    prefixBytes: Buffer.byteLength(JSON.stringify(prefix)), decisionMs, snapshotMs: snapshot.ms, traceReadMs: trace.ms,
    checkpointReadMs: checkpoints.ms, replayExportMs: exported.ms,
    rebuildWithCheckpointsMs: retained.ms, rebuildWithoutCheckpointsMs: lean.ms,
    rssBytes: process.memoryUsage.rss(), processRssHighWaterBytes: process.resourceUsage().maxRSS * 1024,
  };
}

const config = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''));
const installed = time(() => assemble(config));
assert(installed.value.ok, 'Configuration could not be assembled');
const { definition, runtime, configuration, identity } = installed.value.value;
const created = time(() => new BattleRuntime(definition, { seed: configuration.seed, budget: configuration.tickBudget }));
const ticks = time(() => {
  let steps = 0;
  while (steps < 200 && created.value.searchPosition().status === 'running') {
    created.value.stepForSearch();
    steps++;
  }
  return steps;
});

let last = 'depth';
let cumulativeDecisionMs = 0;
const samples = [];
for (let depth = 1; depth <= Math.max(...marks); depth++) {
  const driven = time(() => advanceSolver(runtime, { sample: 'windows' }));
  cumulativeDecisionMs += driven.ms;
  const stop = driven.value;
  last = stop.kind;
  if (marks.has(depth) || stop.kind !== 'decision')
    samples.push(measurePrefix(definition, runtime, depth, cumulativeDecisionMs));
  if (stop.kind !== 'decision') break;
  const action = stop.actions.find(action => action.kind === 'ultimate') ??
    stop.actions.find(action => action.kind === 'choose' && action.selected === 'skill') ?? stop.actions[0];
  const applied = time(() => applySolverAction(runtime, action));
  cumulativeDecisionMs += applied.ms;
}

console.log(JSON.stringify({
  machine: { platform: platform(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length, node: process.version },
  stageId: configuration.stage.stageId, seed: configuration.seed, identity,
  assembleMs: installed.ms, runtimeCreateMs: created.ms, noSnapshotTicks: ticks.value, noSnapshotTicksMs: ticks.ms, last,
  result: runtime.nodeResult(), samples,
}, null, 2));
