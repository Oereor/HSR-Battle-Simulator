import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BattleRuntime, createScenarioDefinition } from '../dist/headless/index.js';
import { recordedOpening } from './recorded-opening.mjs';
import { digest, read } from './search-checkpoint.mjs';
import { searchVerifiedPrefix } from './search-verified-prefix.mjs';

const { values } = parseArgs({ options: {
  resume: { type: 'string', default: '.video-evidence/sw/search-progress.json' },
  branches: { type: 'string', default: '16' },
} });
const evidence = new URL('../docs/investigations/scenario-e/video-verification/', import.meta.url);
const opening = await read(new URL('opening.json', evidence));
const footage = await read(new URL('video-metadata.json', evidence));
const observations = await read(new URL('observations.json', evidence));
const timestamps = await read(new URL('frame-index.json', evidence));
const keys = { '右上总伤害': 'actionDamage', '共享笑点': 'fieldResource:moc/30149/punchline' };
const anchor = { wave: 1, boundary: 'actionCompleted', actor: 'silver-wolf-lv999', skill: 'technique' };
const checks = observations.filter(row => row.frame === 436).map(row => {
  assert.equal(row.confidence, 'observed');
  assert.equal(row.pts, timestamps[row.frame]);
  assert(keys[row.screen]);
  return { id: 'opening-box/' + keys[row.screen], evidence: { video: footage.video, pts: row.pts }, anchor,
    observations: [{ metric: keys[row.screen], comparison: row.screen === '右上总伤害'
      ? { kind: 'display', value: row.value, format: 'integerTruncated' }
      : { kind: 'exact', value: row.value } }] };
});
assert.equal(checks.length, 2);
const engine = new URL('../dist/headless/', import.meta.url);
const hash = createHash('sha256');
for (const file of (await readdir(engine, { recursive: true })).filter(f => /\.(js|json)$/.test(f)).sort()) {
  hash.update(file.replaceAll('\\', '/') + '\0');
  hash.update(await readFile(new URL(file.replaceAll('\\', '/'), engine)));
}
const searchSources = await Promise.all(['verify-elation-prefix.mjs', 'search-verified-prefix.mjs', 'search-checkpoint.mjs',
  'recorded-opening.mjs'].map(file => readFile(new URL(file, import.meta.url), 'utf8')));
const definition = createScenarioDefinition('elation-moc', { opening: recordedOpening(opening) });
const key = digest([footage.sha256, new BattleRuntime(definition).exportReplay().version, checks,
  hash.digest('hex'), searchSources]);
const stopAt = battle => battle.history().some(event => event.kind === 'checkpoint' && event.label === 'action' &&
  event.context.actor === anchor.actor && event.context.skill === anchor.skill);
const { frontier, examined, best, failures, matches } = await searchVerifiedPrefix({
  definition, checks, stopAt, budget: Number(values.branches), key, path: values.resume,
});
console.log(JSON.stringify({ key, checkpoint: fileURLToPath(new URL('observations.json', evidence)),
  examined, pending: frontier.length, matchingPrefixes: matches.length, completeWitness: false,
  recordedDamage: checks.find(c => c.observations[0].metric === 'actionDamage').observations[0].comparison.value,
  best: best?.actual, legalDamageTotals: [...new Set(failures.concat(matches).flatMap(({ actual }) =>
    actual.filter(([metric]) => metric === 'actionDamage').map(([, total]) => Math.trunc(total))))].sort((a,b) => a-b),
}, null, 2));
