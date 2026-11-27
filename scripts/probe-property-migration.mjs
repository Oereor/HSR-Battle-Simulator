import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compilePropertyReadFragment, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const selected = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', selected + '^{commit}').trim();
const load = file => SourceDocument.parse(file, revision, git('show', revision + ':' + file), {
  numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
});
const loadAbility = file => load('Config/ConfigAbility/' + file);

const shared = load('Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json');
const samples = [
  {
    node: loadAbility('Activity/Activity_ExpeditionBattle_Ability.json').at(
      '/AbilityList/13/Modifiers/Modifier_Activity_ExpeditionBattle_Ability_014_Sub/_CallbackList/0/CallbackConfig/0/SuccessTaskList/1'),
    projection: 'attack', expected: 7,
  },
  {
    node: loadAbility('Equip/EquipmemtAbility.json').at('/AbilityList/61/Modifiers/MEquip_21039_Main/_CallbackList/0/CallbackConfig/0'),
    projection: 'defense', expected: 4,
  },
  { node: shared.at('/TaskListTemplate/0/TaskList/3'), projection: 'maxHp', expected: 20 },
  ...Array.from({ length: 14 }, (_, offset) => ({
    node: shared.at('/TaskListTemplate/' + (offset + 7) + '/TaskList/0'), projection: 'maxToughness', expected: 9,
  })),
];

const readTarget = { kind: 'selected' };
const self = { kind: 'self' };
const literal = value => ({ kind: 'literal', value });
const entities = [
  { id: 'test', kind: 'avatar', team: 'allies', hp: 20, energy: { value: 0, max: 100 } },
  { id: 'meter', kind: 'monster', team: 'enemies', hp: 20, stats: { attack: 7, defense: 4 }, toughness: 9 },
];
const makeBindings = (node, projection) => ({
  properties: new Map([[node.value.Value, projection]]),
  variables: new Map([[node.value.DynamicKey, { type: 'declare', scope: 'execution', name: 'reading' }]]),
  targetAliases: { [node.value.ReadTargetType.Alias]: readTarget },
});

function execution(tasks, modifiers) {
  const engine = new BattleEngine({ entities, initial: ['test', 'meter'], abilities: [{ id: 'measure', tasks }], modifiers });
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'measure', targets: ['e2'] });
  assert.equal(engine.run().kind, 'stalled');
  return engine.snapshot();
}

function probe({ node, projection, expected }) {
  const result = compilePropertyReadFragment(node, makeBindings(node, projection));
  assert.equal(result.status, 'converted');
  assert.deepEqual(result.value.sourceRef, node.source);
  const state = execution([
    { type: 'damage', target: readTarget, amount: literal(4) }, { type: 'toughness', target: readTarget, amount: literal(4) }, result.value,
    { type: 'resource', target: self, resource: { kind: 'energy' }, delta: { kind: 'var', scope: 'execution', name: 'reading' } },
  ], []);
  assert.equal(state.entities[0].energy.value, expected);
  assert.equal(state.entities[1].health.hp, 16);
  assert.equal(state.entities[1].toughness.value, 5);
  return { source: node.source, projection, measured: expected, records: result.records };
}

const scopedNode = loadAbility('BattleEvent/Activity_FinalityBattle_1_Ability.json').at(
  '/GlobalModifiers/Modifier_Activity_FinalityBattle_1_Common_MonsterExtraStanceState/_CallbackList/3/CallbackConfig/0/SuccessTaskList/0');
const scopedBinding = makeBindings(scopedNode, 'maxToughness');
const scoped = compilePropertyReadFragment(scopedNode, { ...scopedBinding,
  variables: new Map([[scopedNode.value.DynamicKey, { type: 'set', scope: 'modifier', name: 'reading', sourceScope: 'ContextModifier' }]]),
});
assert.equal(scoped.status, 'converted');
const scopedSample = execution([{ type: 'addModifier', target: self, modifier: 'record' }], [
  { id: 'record', variables: { reading: 0 }, onCreate: [scoped.value] },
]).modifiers[0].variables.reading;
assert.equal(scopedSample, 9);

const unsupportedTarget = loadAbility('Activity/Activity_FateRin_Monster_Ability_Preview.json').at(
  '/AbilityList/22/Modifiers/Modifier_FateRin_MonsterPreview_4014034/_CallbackList/2/CallbackConfig/0/SuccessTaskList/0');
const diagnostics = [
  { node: scopedNode, options: scopedBinding, suffix: '/ContextScope', code: 'unsupported-field' },
  { node: unsupportedTarget, options: makeBindings(unsupportedTarget, 'hp'), suffix: '/ReadTargetType/$type', code: 'unsupported-type' },
].map(({ node, options, suffix, code }) => {
  const source = { ...node.source, pointer: node.source.pointer + suffix };
  assert.throws(() => compilePropertyReadFragment(node, options), error => {
    assert.equal(error.diagnostic?.code, code);
    assert.deepEqual(error.diagnostic.source, source);
    return true;
  });
  return { source, code };
});

console.log(JSON.stringify({ revision, checks: samples.map(probe),
  scoped: { source: scopedNode.source, measured: scopedSample, records: scoped.records }, diagnostics }, null, 2));
