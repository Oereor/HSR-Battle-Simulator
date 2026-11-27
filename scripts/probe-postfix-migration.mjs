import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compilePostfixFragment, expectNumber, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const revision = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const load = name => {
  const path = 'Config/ConfigAbility/' + name;
  const text = execFileSync('git', ['-C', root, 'show', revision + ':' + path], {
    encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
  });
  return SourceDocument.parse(path, revision, text, { numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000 });
};
const extraA = load('Avatar/Avatar_Asta_00_Ability.json');
const extraB = load('Avatar/Avatar_Bronya_00_Ability.json');
const legacy = load('EquipmemtAbility.json');
const cases = [
  { doc: extraA, pointer: '/AbilityList/1/OnStart/6/SuccessTaskList/0/Chance/PostfixExpr', code: 'AQAR', expected: () => 2 },
  { doc: extraA, pointer: '/AbilityList/3/OnStart/6/TaskList/0/TemplateParamSequences/ParamTaskList/TaskList/3/AttackProperty/StanceValue/PostfixExpr',
    code: 'AQAAAAQR', expected: fixed => 2 * fixed },
  { doc: extraB, pointer: '/AbilityList/3/OnStart/4/SuccessTaskList/0/LifeTime/PostfixExpr', code: 'AQABAQIR', expected: () => 2 + 3 },
  { doc: extraB, pointer: '/AbilityList/7/OnStart/3/Value/PostfixExpr', code: 'AQABAQQR', expected: () => 2 * 3 },
];
const probes = cases.map(({ doc, pointer, code, expected }) => {
  const node = doc.at(pointer);
  assert.equal(node.value.OpCodes, code);
  const bindings = new Map(node.value.DynamicHashes.map((hash, i) => [hash, 'input' + i]));
  const parameters = Object.fromEntries([...bindings.values()].map((name, i) => [name, i + 2]));
  const compiled = compilePostfixFragment(node, bindings);
  const engine = new BattleEngine({
    entities: [
      { id: 'tester', kind: 'avatar', team: 'allies', hp: 100 },
      { id: 'marker', kind: 'monster', team: 'enemies', hp: 100 },
    ],
    initial: ['tester', 'marker'],
    abilities: [{ id: 'probe', parameters, tasks: [{
      type: 'damage', target: { kind: 'enemies' }, amount: compiled.expression, sourceRef: compiled.source,
    }] }],
  });
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'probe' });
  assert.equal(engine.run().kind, 'stalled');
  const event = engine.trace().find(event => event.type === 'damage');
  const fixed = node.value.FixedValues.length ? expectNumber(doc.at(pointer + '/FixedValues/0/Value')) : undefined;
  assert.equal(event?.data.amount, expected(fixed));
  assert.deepEqual(event?.sourceRef, node.source);
  assert.throws(() => compilePostfixFragment(node, new Map()), { diagnostic: {
    code: 'missing-parameter', source: { ...node.source, pointer: pointer + '/DynamicHashes/0' },
    message: 'Dynamic hash requires an explicit runtime parameter binding', byteOffset: 0,
  } });
  return { source: node.source, operations: compiled.instructions.map(x => x.operation), probeAmount: event.data.amount };
});
const negatives = [
  [extraB, '/AbilityList/8/Modifiers/Avatar_Bronya_AttackPreshow/ModifierAffectedPreshowConfig/ActionDelayPreshowConfig/AddDelayRatio/PostfixExpr', '0x0e'],
  [legacy, '/AbilityList/1/Modifiers/MEquip_20000_Main/_CallbackList/0/CallbackConfig/0/PropertyValue/PostfixExpr', '0x0a'],
].map(([doc, pointer, opcode]) => {
  const node = doc.at(pointer);
  assert.throws(() => compilePostfixFragment(node, new Map()), { diagnostic: {
    code: 'unsupported-opcode', source: { ...node.source, pointer: pointer + '/OpCodes' },
    message: 'Opcode outside the candidate subset: ' + opcode, byteOffset: 2,
  } });
  return { source: node.source, outcome: 'unsupported-opcode' };
});
console.log(JSON.stringify({ revision, probes, negatives }, null, 2));
