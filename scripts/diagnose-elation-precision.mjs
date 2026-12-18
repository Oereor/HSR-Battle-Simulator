import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BattleRuntime, createScenarioDefinition } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

// Diagnostic arithmetic over an existing legal replay. No runtime or observation changes.
const dir = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const load = name => read(new URL(name + '.json', dir));
const { values: args } = parseArgs({ options: {
  checkpoint: { type: 'string', default: 'search-continuation' },
  output: { type: 'string', default: 'precision-continuation' }, write: { type: 'boolean' },
} });
const checkpoint = await load(args.checkpoint);
const opening = await load('opening');
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const battle = BattleRuntime.replay(definition, checkpoint.prefix);
for (const selected of checkpoint.diagnosticSuffix) {
  const window = battle.advance().window;
  assert(window);
  battle.submit(window.id, selected);
}
battle.advance();
assert.equal(digest(BattleRuntime.replay(definition, battle.exportReplay()).history()), digest(battle.history()));
const hits = battle.history().filter(e => e.kind === 'damage' && e.context.skill === 'enhancedBasic');
const firstAction = hits[0].context.action;
const first = hits.filter(e => e.context.action === firstAction);
assert.equal(first.length, 108);
const observations = await load('observations');
const boundaries = [[1416, 34], [1432, 36], [1448, 70], [1464, 72], [1480, 104], [1496, 106], [1544, 108]];
const rows = boundaries.map(([frame, hitCount]) => ({ frame, hitCount,
  observed: observations.find(r => r.frame === frame && r.screen === '右上总伤害').value }));
const amount = e => e.detail.creditedDamage ?? e.detail.result.damage;
const sum = values => values.reduce((a, b) => a + b, 0);
const f = Math.fround;
const policies = {
  binary64: events => sum(events.map(amount)),
  binary32Hits: events => sum(events.map(e => f(amount(e)))),
  binary32Running: events => events.reduce((total, e) => f(total + f(amount(e))), 0),
  binary32Final: events => f(sum(events.map(amount))),
  integerHits: events => sum(events.map(e => Math.trunc(amount(e)))),
  binary32ByTarget: events => {
    const totals = new Map();
    for (const e of events) totals.set(e.detail.target, f((totals.get(e.detail.target) ?? 0) + f(amount(e))));
    return [...totals.values()].reduce((a, b) => f(a + b), 0);
  },
  binary32ByAttack: events => {
    const totals = new Map();
    for (const e of events) totals.set(e.detail.attack ?? e.cause,
      f((totals.get(e.detail.attack ?? e.cause) ?? 0) + f(amount(e))));
    return [...totals.values()].reduce((a, b) => f(a + b), 0);
  },
};
const results = Object.entries(policies).map(([policy, calculate]) => {
  const checks = rows.map(row => {
    const actual = calculate(first.slice(0, row.hitCount));
    return { ...row, actual, displayed: Math.trunc(actual), matched: Math.trunc(actual) === row.observed };
  });
  return { policy, matches: checks.filter(r => r.matched).length, checks };
});
// No tested aggregation-only policy explains all seven reliable cumulative readings.
assert(results.every(r => r.matches < rows.length));
assert.deepEqual(results[0].checks.filter(r => !r.matched).map(r => r.frame), [1480, 1544]);
const result = {
  key: digest([checkpoint.key, observations, await readFile(import.meta.filename, 'utf8')]),
  parent: checkpoint.key, status: 'diagnostic', completeWitness: false,
  scope: 'Saved candidate only. Hit calculations and authoritative state remain binary64. Arithmetic policies are hypotheses.',
  results,
  hits: first.map((e, index) => ({ hit: index + 1, trace: e.sequence, label: e.label,
    actor: e.detail.actor, target: e.detail.target, attack: e.detail.attack ?? e.cause,
    kind: e.detail.kind, amount: amount(e), theoretical: e.detail.result.damage,
    hpBefore: e.detail.hpBefore, hpAfter: e.detail.hpAfter })),
};
const output = new URL(args.output + '.json', dir);
if (args.write) await saveCheckpoint(fileURLToPath(output), result);
else assert.equal(digest(await read(output)), digest(result));
console.log(JSON.stringify({ parent: result.parent, results: results.map(({ policy, matches }) => ({ policy, matches })),
  completeWitness: false }, null, 2));
