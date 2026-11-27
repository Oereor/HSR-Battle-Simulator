import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compilePostfixFragment, compileVariableWriteFragment, expectNumber, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const revisionArg = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', revisionArg + '^{commit}').trim();
const load = file => SourceDocument.parse(file, revision, git('show', revision + ':' + file), {
  numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
});
const publicTemplates = load('Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json');
const options = { division: 'candidate' };

function run(compiled, parameters, setup = []) {
  const engine = new BattleEngine({
    entities: [
      { id: 'tester', kind: 'avatar', team: 'allies', hp: 100, energy: { value: 0, max: 100 } },
      { id: 'marker', kind: 'monster', team: 'enemies', hp: 100 },
    ],
    initial: ['tester', 'marker'],
    abilities: [{ id: 'probe', parameters, tasks: [...setup, {
      type: 'resource', target: { kind: 'self' }, resource: { kind: 'energy' }, delta: compiled.expression, sourceRef: compiled.source,
    }] }],
  });
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'probe' });
  assert.equal(engine.run().kind, 'stalled');
  const event = engine.trace().find(event => event.type === 'resourceChanged');
  assert.deepEqual(event.sourceRef, compiled.source);
  assert.equal(engine.snapshot().entities[0].energy.value, event.data.requested);
  return event.data.requested;
}

function probe({ node, hashes, offsets, cases, expected }) {
  assert.deepEqual(node.value.DynamicHashes, hashes);
  const names = hashes.map((_, index) => 'input' + index);
  const bindings = new Map(hashes.map((hash, index) => [hash, names[index]]));
  const encodedSource = { ...node.source, pointer: node.source.pointer + '/OpCodes' };
  assert.throws(() => compilePostfixFragment(node, bindings), error => {
    assert.equal(error.diagnostic?.code, 'unsupported-opcode');
    assert.equal(error.diagnostic.byteOffset, offsets[0]);
    assert.deepEqual(error.diagnostic.source, encodedSource);
    return true;
  });
  const compiled = compilePostfixFragment(node, bindings, options);
  const division = compiled.instructions.filter(instruction => instruction.operation === 'divide');
  assert.deepEqual(division.map(instruction => instruction.byteOffset), offsets);
  assert.ok(division.every(instruction => instruction.source.pointer === encodedSource.pointer));
  const results = cases.map(inputs => {
    const parameters = Object.fromEntries(names.map((name, index) => [name, inputs[index]]));
    const value = run(compiled, parameters);
    assert.equal(value, expected(...inputs));
    return value;
  });
  return { source: node.source, division, results };
}

const cases = [
  {
    node: load('Config/Activity/RtBattle/Ability/SkillTree/RtBattleSkillTree_Advance.json').at(
      '/AbilityList/1/Modifiers/RTM_SkillTree_AdvancedTree_Point2/OnAbilityPropertyChange/0/OnChange/2/Value/PostfixExpr'),
    hashes: [-978103932, -1309867853], offsets: [4], cases: [[18, 30], [7, 24]], expected: (left, right) => left / right,
  },
  {
    node: load('Config/ConfigAbility/BattleEvent/GridFight/3.5/OriginAbility/GridFight_Origin_1007_StageAbility.json').at(
      '/AbilityList/10/OnStart/15/WaitTime/PostfixExpr'),
    hashes: [], offsets: [4], cases: [[]], expected: () => 255 / 60,
  },
  {
    node: load('Config/ConfigAbility/BattleEvent/FantasticStoryHard_Ability_2.json').at('/AbilityList/2/OnAdd/0/ResetValue/PostfixExpr'),
    hashes: [-306009452], offsets: [4], cases: [[75], [30]], expected: value => value / 100,
  },
];

const factors = [2, 1, 2, 1.5, 1, 0.5, 0.5, 2, 1, 2, 1.5, 1, 0.5, 0.5];
const shared = factors.map((factor, offset) => {
  const slot = offset + 7;
  const index = slot === 7 ? 3 : slot < 14 ? 2 : 1;
  const node = publicTemplates.at('/TaskListTemplate/' + slot + '/TaskList/' + index + '/AttackProperty/BreakDamagePercentage/PostfixExpr');
  return probe({ node, hashes: [-1293338785, -276098552], offsets: [8, 13], cases: [[18, 3], [11, 7]],
    expected: (left, right) => factor * (2 + left / right) / 4 });
});

const localDocument = load('Config/ConfigAbility/BattleEvent/GridFight/4.7/OriginAbility/GridFight_Origin_200502_StageAbility.json');
const local = '/AbilityList/0/TaskListTemplate/7/TaskList';
const declaration = localDocument.at(local + '/0');
const unit = localDocument.at(local + '/0/ResetValue/FixedValue/Value');
const expression = localDocument.at(local + '/3/AttackProperty/BreakDamagePercentage/PostfixExpr');
assert.equal(declaration.value.$type, 'RPG.GameCore.DefineDynamicValue');
assert.equal(declaration.value.DynamicKey.Value, 'StanceUnit');
assert.equal(declaration.value.TargetType.Alias, 'Caster');
assert.equal(expectNumber(unit), 30);
assert.deepEqual(expression.value, publicTemplates.at(shared[0].source.pointer).value);
const initializer = compileVariableWriteFragment(declaration, { policy: 'projectVariable',
  variables: new Map([['StanceUnit', { scope: 'execution', name: 'unit' }]]), targetAliases: { Caster: { kind: 'self' } } });
assert.equal(initializer.status, 'converted');
const compiledLocal = compilePostfixFragment(expression, new Map([
  [-1293338785, 'measurement'], [-276098552, { scope: 'execution', name: 'unit' }],
]), options);
const localValue = run(compiledLocal, { measurement: 18 }, [initializer.value]);
assert.equal(localValue, 2 * (2 + 18 / expectNumber(unit)) / 4);
const localProbe = { source: expression.source, division: compiledLocal.instructions.filter(rhs => rhs.operation === 'divide'),
  results: [localValue], declarationRecords: initializer.records };

const other = load('Config/ConfigAbility/BattleEvent/FantasticStoryHard_Ability_2.json');
const assignment = other.at('/AbilityList/5/OnStart/13/SuccessTaskList/5');
const call = other.at('/AbilityList/5/OnStart/13/SuccessTaskList/13/TaskList/3/SuccessTaskList/0');
assert.equal(assignment.value.DynamicKey.Value, 'StanceUnit');
assert.equal(assignment.value.ResetValue.FixedValue.Value, expectNumber(unit));
assert.equal(call.value.Name, publicTemplates.at('/TaskListTemplate/7/Name').value);

console.log(JSON.stringify({ revision, checks: cases.map(probe), shared,
  local: { declaration: declaration.source, unit: unit.source, probe: localProbe, otherDeclaration: assignment.source, call: call.source }, options }, null, 2));
