import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compilePostfixFragment, compileVariableWriteFragment, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const selected = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', selected + '^{commit}').trim();
const load = file => SourceDocument.parse(file, revision, git('show', revision + ':' + file), {
  numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
});
const loadAbility = file => load('Config/ConfigAbility/' + file);

function measure(tasks, options = {}) {
  const engine = new BattleEngine({
    entities: [
      { id: 'tester', kind: 'avatar', team: 'allies', hp: 20, energy: { value: 10, max: 100 } },
      { id: 'dummy', kind: 'monster', team: 'enemies', hp: 20 },
    ],
    initial: ['tester', 'dummy'], abilities: [{ id: 'probe', tasks, parameters: options.parameters, variables: options.variables }],
    templates: options.templates,
  });
  engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'probe' });
  assert.equal(engine.run().kind, 'stalled');
  const event = engine.trace().find(e => e.type === 'resourceChanged');
  assert.equal(engine.snapshot().entities[0].energy.value, 10 + event.data.requested);
  return event;
}

const energy = (delta, sourceRef) => ({ type: 'resource', target: { kind: 'self' }, resource: { kind: 'energy' }, delta, sourceRef });
const local = (scope, name) => ({ kind: 'var', scope, name });
const opts = { negation: 'candidate' };
const equipTrail = '/Modifiers/MEquip_20015_Main/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0/NormalizedValue/PostfixExpr';
const current = loadAbility('Equip/EquipmemtAbility.json').at('/AbilityList/16' + equipTrail);
const legacy = loadAbility('EquipmemtAbility.json').at('/AbilityList/16' + equipTrail);
assert.deepEqual(current.value.DynamicHashes, legacy.value.DynamicHashes);
assert.deepEqual([...Buffer.from(legacy.value.OpCodes, 'base64')], [1, 0, 7, 10]);

const unary = [
  { node: current, hash: -1928492453, operand: 0.625, expected: -0.625 },
  { node: loadAbility('BattleEvent/StrongChallenge_Talent_Ability.json').at(
    '/AbilityList/29/Modifiers/MStrongChallenge_Talent_StageAbility_0703_PLY_Bonus/_CallbackList/0/CallbackConfig/0/AddNormalizedValue/PostfixExpr'),
    expected: -1 },
  { node: loadAbility('Avatar/Avatar_DanHeng_00_Ability.json').at(
    '/AbilityList/7/Modifiers/SkillPreShowModifier2/ModifierAffectedPreshowConfig/ActionDelayPreshowConfig/AddSpeedRatio/PostfixExpr'),
    hash: 769117057, operand: 0.25, expected: -0.25 },
].map(({ node, hash, operand, expected }) => {
  const bindings = new Map(hash === undefined ? [] : [[hash, 'operand']]);
  assert.deepEqual(node.value.DynamicHashes, hash === undefined ? [] : [hash]);
  assert.throws(() => compilePostfixFragment(node, bindings), { diagnostic: { code: 'unsupported-opcode', byteOffset: 2,
    source: { ...node.source, pointer: node.source.pointer + '/OpCodes' }, message: 'Opcode outside the candidate subset: 0x0e' } });
  const compiled = compilePostfixFragment(node, bindings, opts);
  const [negation] = compiled.instructions.filter(i => i.operation === 'negate');
  assert.equal(negation.byteOffset, 2);
  const event = measure([energy(compiled.expression, compiled.source)], { parameters: operand === undefined ? {} : { operand } });
  assert.equal(event.data.requested, expected);
  assert.deepEqual(event.sourceRef, node.source);
  return { source: node.source, operation: negation, result: event.data.requested };
});
const legacyError = { source: { ...legacy.source, pointer: legacy.source.pointer + '/OpCodes' }, code: 'unsupported-opcode', byteOffset: 2 };
assert.throws(() => compilePostfixFragment(legacy, new Map(), opts), error => {
  assert.deepEqual(error.diagnostic.source, legacyError.source);
  assert.equal(error.diagnostic.code, legacyError.code);
  assert.equal(error.diagnostic.byteOffset, 2);
  return true;
});

const declaration = loadAbility('BattleEvent/EvolveBuild_01_Weapon_S2.json').at('/GlobalTemplates/15/TaskList/8');
const update = loadAbility('BattleEvent/FightFest_Level_Ability.json').at('/AbilityList/50/OnStart/0/SuccessTaskList/0');
const bindings = { policy: 'projectVariable', targetAliases: { Caster: { kind: 'self' } }, variables: new Map([
  ['Template_TimeStamp', { scope: 'template', name: 'output', sourceScope: 'ContextTaskTemplate' }],
  ['StanceUnit', { scope: 'execution', name: 'output' }],
  ['TargetStance', { scope: 'execution', name: 'observation' }],
]) };
const init = compileVariableWriteFragment(declaration, bindings);
const set = compileVariableWriteFragment(update, bindings);
assert.equal(init.status, 'converted');
assert.equal(set.status, 'converted');
const localResult = measure([{ type: 'template', template: 'read', args: {} }], { templates: [
  { id: 'read', parameters: [], tasks: [init.value, energy(local('template', 'output'))] },
] }).data.requested;
const updateResult = measure([set.value, energy(local('execution', 'output'))], { variables: { output: 4 } }).data.requested;
assert.equal(localResult, 1);
assert.equal(updateResult, 30);

const missingReset = loadAbility('BattleEvent/GridFight/4.7/OriginAbility/GridFight_Origin_200502_StageAbility.json').at(
  '/AbilityList/0/TaskListTemplate/7/TaskList/1');
const custom = load('Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate_Chess.json').at('/TaskListTemplate/0/TaskList/0');
const entityScope = loadAbility('EquipmemtAbility.json').at(
  '/AbilityList/91/Modifiers/MEquip_21031_Main/_CallbackList/0/CallbackConfig/0/SuccessTaskList/0/SuccessTaskList/1');
const modeLimit = loadAbility('GridFight/3.5/Avatar_GridFight_Cipher_00_Ability.json').at(
  '/GlobalModifiers/MAvatar_GridFight_Cipher_BpKuoSan/_CallbackList/4/CallbackConfig/0');
assert.equal(custom.value.DynamicKey.Custom, true);
const unsupported = [
  { node: missingReset, code: 'invalid-shape', suffix: '/ResetValue' },
  { node: custom, code: 'invalid-shape', suffix: '/ResetValue' },
  { node: entityScope, code: 'unsupported-field', suffix: '/ContextScope' },
  { node: modeLimit, code: 'unsupported-field', suffix: '/LimitToStandardMode' },
].map(({ node, code, suffix }) => {
  const source = { ...node.source, pointer: node.source.pointer + suffix };
  assert.throws(() => compileVariableWriteFragment(node, bindings), error => {
    assert.equal(error.diagnostic.code, code);
    assert.deepEqual(error.diagnostic.source, source);
    return true;
  });
  return { source, code };
});

const levelConfig = loadAbility('Level/Rogue_S4/Level_RogueBuff_Ability_Harmony_S4.json');
const entityDeclaration = levelConfig.at('/AbilityList/0/OnAdd/3/SuccessTaskList/0');
const entityUpdate = levelConfig.at('/AbilityList/8/OnAdd/1/FailedTaskList/2');
const entityRead = levelConfig.at('/AbilityList/6/Modifiers/Modifier_StageAbility_616941_Avatar/_CallbackList/2/CallbackConfig/0/TaskList/0/MaxLayer/PostfixExpr');
assert.equal(entityDeclaration.value.DynamicKey.Value, entityUpdate.value.DynamicKey.Value);
const entity = id => ({ kind: 'entity', id });
const name = 'layer';
const entityBindings = {
  policy: 'projectVariable', entityVariables: true, targetAliases: { LevelEntity: { kind: 'selected' } },
  variables: new Map([[entityDeclaration.value.DynamicKey.Value, { scope: 'entity', name }]]),
  parameters: new Map([
    [1625755410, 'seed'], [1697781468, { scope: 'entity', name, target: { kind: 'selected' } }], [59671469, 'bonus'],
  ]),
};
const declareEntity = compileVariableWriteFragment(entityDeclaration, entityBindings);
const updateEntity = compileVariableWriteFragment(entityUpdate, entityBindings);
assert.equal(declareEntity.status, 'converted');
assert.equal(updateEntity.status, 'converted');
const readEntity = compilePostfixFragment(entityRead, new Map([[1697781468, { scope: 'entity', name, target: entity('e3') }]]));
const readFromCallback = energy(readEntity.expression, readEntity.source);
const original = new BattleEngine({
  entities: [
    { id: 'author', kind: 'avatar', team: 'allies', hp: 20 },
    { id: 'observer', kind: 'avatar', team: 'allies', hp: 20,
      energy: { value: 10, max: 100 }, modifiers: ['watch'] },
    { id: 'carrier', kind: 'battleEvent', team: 'allies' },
    { id: 'dummy', kind: 'monster', team: 'enemies', hp: 20 },
  ],
  initial: ['author', 'observer', 'carrier', 'carrier', 'dummy'],
  abilities: [
    { id: 'declare', parameters: { seed: 0 }, tasks: [declareEntity.value] },
    { id: 'update', parameters: { bonus: 0 }, tasks: [updateEntity.value] },
    { id: 'scan', tasks: [{ type: 'setPhase', phase: 'first' }] },
    { id: 'rescan', tasks: [{ type: 'setPhase', phase: 'second' }] },
  ],
  modifiers: [{ id: 'watch', callbacks: [{ event: 'phaseChanged', variables: { layer: 80 }, tasks: [readFromCallback] }] }],
});
const settle = (actor, ability, targets, args) => {
  original.request({ kind: 'insertAbility', actor, ability, targets, args });
  assert.equal(original.run().kind, 'stalled');
};
settle('e1', 'declare', ['e3'], { seed: 4 });
settle('e1', 'declare', ['e4'], { seed: 9 });
settle('e1', 'scan');
settle('e2', 'update', ['e3'], { bonus: 3 });
settle('e1', 'rescan');
const callbackReads = original.trace().filter(event => event.type === 'resourceChanged');
assert.deepEqual(callbackReads.map(event => event.data.requested), [4, 7]);
assert(callbackReads.every(event => event.actor === 'e2' && event.target === 'e2'));
for (const event of callbackReads) assert.deepEqual(event.sourceRef, entityRead.source);
assert.deepEqual(original.snapshot().entityVariables, { e3: { layer: 7 }, e4: { layer: 9 } });

const opaqueTarget = loadAbility('Monster/Monster_W2_Xuanlu_04_Ability.json').at('/AbilityList/3/OnStart/6');
const invalidEntityTarget = { source: { ...opaqueTarget.source, pointer: opaqueTarget.source.pointer + '/TargetType/$type' },
  code: 'unsupported-type' };
assert.throws(() => compileVariableWriteFragment(opaqueTarget, {
  ...entityBindings, variables: new Map([['CanUseUltra', { scope: 'entity', name: 'flag' }]]),
}), error => {
  assert.deepEqual(error.diagnostic.source, invalidEntityTarget.source);
  assert.equal(error.diagnostic.code, invalidEntityTarget.code);
  return true;
});

console.log(JSON.stringify({ revision, unary, legacy: legacyError,
  writes: [{ source: declaration.source, records: init.records, result: localResult },
    { source: update.source, records: set.records, result: updateResult }],
  entityWrites: [...declareEntity.records, ...updateEntity.records],
  callbackReads: { source: entityRead.source, results: callbackReads.map(event => event.data.requested) },
  entityState: original.snapshot().entityVariables,
  unsupported: [...unsupported, invalidEntityTarget], opaqueKey: { ...custom.source, pointer: custom.source.pointer + '/DynamicKey/Custom' } }, null, 2));
