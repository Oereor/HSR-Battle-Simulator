import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compileTargetFragment, expectArray, expectObject, SourceDocument, SourceNumber } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const files = ['Avatar_Asta_00_Ability.json', 'Avatar_Bronya_00_Ability.json']
  .map(name => 'Config/ConfigAbility/Avatar/' + name);
const escape = key => key.replaceAll('~', '~0').replaceAll('/', '~1');

function readFragment(file) {
  const content = execFileSync('git', ['-C', root, 'show', revision + ':' + file], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  const document = SourceDocument.parse(file, revision, content, { numberMode: 'retain-lexemes' });
  const cursor = [document.at()];
  for (let i = 0; i < cursor.length; i++) {
    const node = cursor[i];
    const { value, source } = node;
    if (!value || typeof value !== 'object' || value instanceof SourceNumber) continue;
    if (!Array.isArray(value) && value.$type === 'RPG.GameCore.TargetConcat') {
      const targets = expectArray(document.at(source.pointer + '/Targets'))
        .map(child => expectObject(child));
      if (targets.length === 2 && targets.every(entry => entry.$type === 'RPG.GameCore.TargetAlias'
        && typeof entry.Alias === 'string') && targets[0].Alias !== targets[1].Alias) {
        return { node, names: targets.map(entry => entry.Alias) };
      }
    }
    for (const [key, item] of Object.entries(value)) {
      if (item && typeof item === 'object') cursor.push(document.at(source.pointer + '/' + escape(key)));
    }
  }
  throw new Error('No representative two-alias target fragment in ' + file);
}

function probe(file) {
  const { node, names } = readFragment(file);
  assert.throws(() => compileTargetFragment(node, {}), { diagnostic: {
    code: 'missing-symbol', source: { file, revision, pointer: node.source.pointer + '/Targets/0/Alias' },
    message: 'Target alias has no explicit binding',
  } });
  // Bind aliases to original probe entities purely to test structure and execution portability.
  const bindings = Object.fromEntries([[names[0], { kind: 'self' }], [names[1], { kind: 'enemies' }]]);
  const converted = compileTargetFragment(node, bindings);
  assert.equal(converted.status, 'converted');
  const engine = new BattleEngine({
    entities: [
      { id: 'tester', kind: 'avatar', team: 'allies', hp: 10 },
      { id: 'target', kind: 'monster', team: 'enemies', hp: 10 },
    ],
    initial: ['tester', 'target'],
    abilities: [{ id: 'probe', tasks: [{
      type: 'damage', target: converted.value, amount: { kind: 'literal', value: 1 }, sourceRef: node.source,
    }] }],
  });
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'probe' });
  assert.equal(engine.run().kind, 'stalled');
  const hits = engine.trace().filter(e => e.type === 'damage');
  assert.deepEqual(hits.map(e => e.target), ['e1', 'e2']);
  assert.ok(hits.every(e => e.sourceRef.pointer === node.source.pointer));
  return { source: node.source, conversions: converted.records.length, probeTargets: hits.length, unboundAlias: 'missing-symbol' };
}

console.log(JSON.stringify({ revision, checks: files.map(probe) }, null, 2));
