import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compileAttackFragment, compileTargetFragment, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const selected = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', selected + '^{commit}').trim();
const load = file => SourceDocument.parse(file, revision, git('show', revision + ':' + file), {
  numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
});
const loadAbility = file => load('Config/ConfigAbility/' + file);

const samples = [
  { node: loadAbility('BattleEvent/GridFight/4.2/AvatarAbility/BattleEvent_GridFight_Ashveil_00_Ability.json').at(
    '/AbilityList/2/OnStart/12/SuccessTaskList/0'), power: 1, damage: 6, hash: 1728630154 },
  { node: loadAbility('Avatar/Avatar_Luka_00_Ability.json').at('/AbilityList/3/OnStart/10/TaskList/8/SuccessTaskList/0'),
    power: 2, damage: 14, hash: -640166711 },
  { node: loadAbility('Monster/Monster_AML_Minion04_00_Ability.json').at(
    '/GlobalModifiers/MMonster_AML_Minion04_00_Mark/_CallbackList/1/CallbackConfig/0'), power: 3, damage: 22, hash: -1573671216 },
];

const entities = [
  { id: 'operator', kind: 'avatar', team: 'allies', hp: 50, stats: { attack: 8 } },
  { id: 'relay', kind: 'avatar', team: 'allies', hp: 50, stats: { attack: 12 } },
  { id: 'meter', kind: 'monster', team: 'enemies', hp: 50, stats: { defense: 2 } },
];

function battle(task, power) {
  const engine = new BattleEngine({ entities, initial: ['operator', 'relay', 'meter'], abilities: [{ id: 'test', variables: { power }, tasks: [task] }] });
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'test', targets: ['e3'] });
  assert.equal(engine.run().kind, 'stalled');
  const events = engine.trace().filter(e => e.type === 'damage');
  assert.equal(events.length, 1);
  assert.equal(engine.trace().filter(e => e.type === 'receivedAttack').length, 1);
  return events[0];
}

function probe({ node, power, damage, hash }) {
  const alias = node.value.TargetType.Alias;
  const raw = node.value.AttackProperty;
  const element = raw.DamageType.DamageType;
  const category = raw.AttackType;
  assert.equal(raw.FormulaType, undefined);
  assert.equal(raw.FinalFormulaType, undefined);
  assert.deepEqual(raw.DamagePercentage.PostfixExpr.DynamicHashes, [hash]);
  const options = { policy: 'projectAttack', targetAliases: { [alias]: { kind: 'selected' } },
    elements: new Map([[element, 'probe-element']]), categories: new Map(category ? [[category, 'probe-category']] : []) };
  assert.throws(() => compileAttackFragment(node, options), error => {
    assert.equal(error.diagnostic?.code, 'missing-parameter');
    assert.equal(error.diagnostic.byteOffset, 0);
    assert.equal(error.diagnostic.source.pointer, node.source.pointer + '/AttackProperty/DamagePercentage/PostfixExpr/DynamicHashes/0');
    return true;
  });
  const converted = compileAttackFragment(node, { ...options, parameters: new Map([[hash, { scope: 'execution', name: 'power' }]]) });
  assert.equal(converted.status, 'converted');
  assert.equal(converted.value.category, category ? 'probe-category' : undefined);
  const event = battle(converted.value, power);
  assert.deepEqual(event.sourceRef, node.source);
  assert.equal(event.data.amount, damage);
  return { source: node.source, records: converted.records, damage };
}

// Exercise a real override selector as part of an original attack, independent of the enclosing raw task.
const override = loadAbility('Activity/Activity_ExpeditionBattle_Ability.json').at(
  '/AbilityList/13/Modifiers/Modifier_Activity_ExpeditionBattle_Ability_014_Sub/_CallbackList/0/CallbackConfig/0/SuccessTaskList/2/TaskList/0/OverrideAttacker');
const overrideTarget = compileTargetFragment(override, { [override.value.Alias]: { kind: 'entity', id: 'e2' } });
assert.equal(overrideTarget.status, 'converted');
const overrideEvent = battle({ type: 'attack', attacker: overrideTarget.value, target: { kind: 'selected' },
  hits: [{ power: { kind: 'literal', value: 1 } }], sourceRef: override.source }, 1);
assert.equal(overrideEvent.actor, 'e1');
assert.equal(overrideEvent.attacker, 'e2');
assert.equal(overrideEvent.data.amount, 10);

const shared = load('Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json');
const unsupported = Array.from({ length: 14 }, (_, offset) => {
  const index = offset + 7;
  const node = shared.at('/TaskListTemplate/' + index + '/TaskList/' + (index === 7 ? 3 : index < 14 ? 2 : 1));
  const source = { ...node.source, pointer: node.source.pointer + '/CanTriggerLastKill' };
  const data = node.value.AttackProperty;
  assert.equal(data.FormulaType, 'ByBreakDamage');
  assert.equal(data.FinalFormulaType, 'ByPureDamage');
  assert.equal(Buffer.from(data.BreakDamagePercentage.PostfixExpr.OpCodes, 'base64')[8], 0x05);
  assert.throws(() => compileAttackFragment(node), error => {
    assert.equal(error.diagnostic?.code, 'unsupported-field');
    assert.deepEqual(error.diagnostic.source, source);
    return true;
  });
  return { source, code: 'unsupported-field', formula: data.FormulaType, finalFormula: data.FinalFormulaType, candidateDivisionOffset: 8 };
});

console.log(JSON.stringify({ revision, checks: samples.map(probe),
  override: { source: override.source, actor: overrideEvent.actor, attacker: overrideEvent.attacker, damage: overrideEvent.data.amount },
  unsupported }, null, 2));
