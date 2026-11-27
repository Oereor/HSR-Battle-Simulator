import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compilePredicateFragment, compileVariableWriteFragment, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const selected = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', selected + '^{commit}').trim();
const load = file => SourceDocument.parse(file, revision, git('show', revision + ':' + file), {
  numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
});

const event = load('Config/ConfigAbility/BattleEvent/EvolveBuild_00_ExpAndLevel.json');
const entityCondition = event.at('/AbilityList/5/Modifiers/BattleEventAbility_VS_Common_BossTest_Modifier/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0/SuccessTaskList/1/Predicate');
const entityInitial = event.at('/AbilityList/5/OnAdd/2');
const entitySet = event.at('/AbilityList/5/Modifiers/BattleEventAbility_VS_Common_WaveTimer_Modifier/_CallbackList/2/CallbackConfig/0/SuccessTaskList/0/FailedTaskList/0/SuccessTaskList/0');
assert.equal(entityInitial.value.DynamicKey.Value, entitySet.value.DynamicKey.Value);
assert.equal(entityInitial.value.DynamicKey.Value, entityCondition.value.DynamicKey.Value);
const lexicalCondition = event.at('/AbilityList/4/OnStart/5/Predicate');
const lexicalSet = event.at('/AbilityList/4/TaskListTemplate/0/TaskList/1');
assert.equal(lexicalCondition.value.DynamicKey.Value, lexicalSet.value.DynamicKey.Value);
const modifierCondition = load('Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json').at(
  '/ModifierMap/MCommon_Element_Entangle/_CallbackList/1/CallbackConfig/3/Predicate');

const options = {
  policy: 'projectVariable', entityVariables: true,
  targetAliases: { LevelEntity: { kind: 'entity', id: 'e3' }, ModifierOwnerEntity: { kind: 'modifierOwner' } },
  variables: new Map([
    [entityCondition.value.DynamicKey.Value, { scope: 'entity', name: 'flag' }],
    [lexicalCondition.value.DynamicKey.Value, { scope: 'execution', name: 'flag', sourceScope: 'ContextAbility' }],
    [modifierCondition.value.DynamicKey.Value, { scope: 'modifier', name: 'flag', sourceScope: 'ContextModifier' }],
  ]),
};
const entities = [
  { id: 'host', kind: 'avatar', team: 'allies', hp: 20, energy: { value: 10, max: 100 } },
  { id: 'listener', kind: 'avatar', team: 'allies', hp: 20, energy: { value: 10, max: 100 } },
  { id: 'carrier', kind: 'battleEvent', team: 'allies' },
  { id: 'dummy', kind: 'monster', team: 'enemies', hp: 20 },
];
const measure = value => ({ type: 'resource', target: { kind: 'self' }, resource: { kind: 'energy' },
  delta: { kind: 'literal', value } });
const setPhase = phase => ({ type: 'setPhase', phase });
const requested = engine => engine.trace().filter(event => event.type === 'resourceChanged');
const settle = (engine, ability) => {
  engine.request({ kind: 'insertAbility', actor: 'e1', ability });
  assert.equal(engine.run().kind, 'stalled');
};
function write(node) {
  const result = compileVariableWriteFragment(node, options);
  assert.equal(result.status, 'converted');
  return result.value;
}
function compare(node) {
  const compiled = compilePredicateFragment(node, options);
  assert.equal(compiled.status, 'converted');
  const task = { type: 'if', predicate: compiled.value, then: [measure(1)], else: [measure(-1)], sourceRef: node.source };
  return { task, records: compiled.records };
}

const persistent = compare(entityCondition);
const entityBattle = new BattleEngine({
  entities: entities.map(definition => definition.id === 'listener' ? { ...definition, modifiers: ['read'] } : definition),
  initial: ['host', 'listener', 'carrier', 'dummy'],
  abilities: [
    { id: 'start', tasks: [write(entityInitial), setPhase('initialized')] },
    { id: 'update', tasks: [write(entitySet), setPhase('updated')] },
  ],
  modifiers: [{ id: 'read', variables: { flag: 8 }, callbacks: [{ event: 'phaseChanged', tasks: [persistent.task] }] }],
});
settle(entityBattle, 'start');
settle(entityBattle, 'update');
assert.deepEqual(requested(entityBattle).map(event => [event.actor, event.data.requested]), [['e2', 1], ['e2', -1]]);
assert.deepEqual(entityBattle.snapshot().entityVariables, { e3: { flag: 0 } });

const lexical = compare(lexicalCondition);
const lexicalBattle = new BattleEngine({
  entities, initial: ['host', 'dummy'],
  abilities: [{ id: 'check', variables: { flag: 0 }, tasks: [lexical.task, write(lexicalSet), lexical.task] }],
});
settle(lexicalBattle, 'check');
assert.deepEqual(requested(lexicalBattle).map(event => event.data.requested), [1, -1]);

const scoped = compare(modifierCondition);
const modifierBattle = new BattleEngine({
  entities: entities.map(definition => definition.id === 'listener' ? { ...definition, modifiers: ['low', 'high'] } : definition),
  initial: ['host', 'listener', 'dummy'],
  abilities: [{ id: 'read', tasks: [setPhase('inspect')] }],
  modifiers: [1, 2].map((flag, index) => ({ id: index === 0 ? 'low' : 'high', variables: { flag },
    callbacks: [{ event: 'phaseChanged', tasks: [scoped.task] }] })),
});
settle(modifierBattle, 'read');
assert.deepEqual(requested(modifierBattle).map(event => [event.actor, event.data.requested]), [['e2', 1], ['e2', -1]]);

const inverse = event.at('/AbilityList/5/Modifiers/BattleEventAbility_VS_Common_WaveTimer_Modifier/_CallbackList/6/CallbackConfig/6/Predicate/PredicateList/1');
const noTarget = load('Config/ConfigAbility/Activity/Activity_FateBoss_Ability.json').at(
  '/GlobalModifiers/MActivity_HeiShengBei_Count/_CallbackList/1/CallbackConfig/1/FailedTaskList/0/SuccessTaskList/1/Predicate');
const expressionLeft = load('Config/ConfigAbility/BattleEvent/Effect/StageAbility_GridFight_Origin_100202_BE_Insert_Effect_Ability.json')
  .at('/AbilityList/0/OnStart/9/Predicate');
const rejected = [
  [inverse, options, 'unsupported-field', '/Inverse'],
  [noTarget, { ...options, variables: new Map([[noTarget.value.DynamicKey.Value, { scope: 'entity', name: 'flag' }]]) },
    'invalid-shape', '/TargetType'],
  [expressionLeft, options, 'unsupported-field', '/DynamicValue'],
].map(([node, bindings, code, suffix]) => {
  const source = { ...node.source, pointer: node.source.pointer + suffix };
  assert.throws(() => compilePredicateFragment(node, bindings), error => {
    assert.equal(error.diagnostic.code, code);
    assert.deepEqual(error.diagnostic.source, source);
    return true;
  });
  return { source, code };
});

console.log(JSON.stringify({
  revision,
  probes: [[entityBattle, persistent], [lexicalBattle, lexical], [modifierBattle, scoped]].map(([battle, probe]) => {
    const observed = requested(battle);
    assert(observed.every(event => JSON.stringify(event.sourceRef) === JSON.stringify(probe.task.sourceRef)));
    return { records: probe.records, observed: observed.map(event => ({ delta: event.data.requested, actor: event.actor, context: event.sourceRef })) };
  }),
  rejected,
}, null, 2));
