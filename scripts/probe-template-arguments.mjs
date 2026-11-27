import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compileTargetFragment, compileTemplateArguments, SourceDocument, TaskTemplateSourceScope } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const selected = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', selected + '^{commit}').trim();
const load = file => SourceDocument.parse(file, revision, git('show', revision + ':' + file), {
  numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
});
const loadEvent = file => load('Config/ConfigAbility/BattleEvent/' + file);

const shared = load('Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json');
const scope = new TaskTemplateSourceScope([shared.at('/TaskListTemplate')]);
const formals = new Map([['Arg0_NormalizedValue', 'amount']]);
const samples = [
  {
    document: loadEvent('BattleEvent_StarBattle2.0.json'), expected: 1,
    pointer: '/GlobalModifiers/Modifier_StageAbility_StarBattle_StanceBreak_3109001_Sub/_CallbackList/1/CallbackConfig/1',
  },
  { document: loadEvent('Activity_LuckyScroll_Ability.json'), pointer: '/AbilityList/19/OnStart/3/TaskList/0', expected: 3 },
];

function probe({ document, pointer, expected }) {
  const call = document.at(pointer);
  assert.equal(call.value.$type, 'RPG.GameCore.IncludeTaskListTemplate');
  const definition = scope.require(document.at(pointer + '/Name'));
  assert.equal(definition.source.pointer, '/TaskListTemplate/43');
  const argumentsNode = document.at(pointer + '/DynamicValues');
  const raw = argumentsNode.value.Arg0_NormalizedValue;
  const callerBindings = new Map();
  if (raw.IsDynamic) {
    const [hash] = raw.PostfixExpr.DynamicHashes;
    assert.equal(hash, 1636086098);
    const missing = document.at(pointer + '/DynamicValues/Arg0_NormalizedValue/PostfixExpr/DynamicHashes/0').source;
    assert.throws(() => compileTemplateArguments(argumentsNode, formals), error => {
      assert.equal(error.diagnostic?.code, 'missing-parameter');
      assert.equal(error.diagnostic.byteOffset, 0);
      assert.deepEqual(error.diagnostic.source, missing);
      return true;
    });
    callerBindings.set(hash, { scope: 'execution', name: 'sample' });
  }
  const compiled = compileTemplateArguments(argumentsNode, formals, callerBindings);
  const sourceTarget = document.at(pointer + '/ParamTarget');
  const boundTarget = compileTargetFragment(sourceTarget, { [sourceTarget.value.Alias]: { kind: 'primary' } });
  assert.equal(boundTarget.status, 'converted');

  // The public definition is linked for provenance only. The effect is an original scalar probe.
  const engine = new BattleEngine({
    entities: [
      { id: 'tester', kind: 'avatar', team: 'allies', hp: 10 },
      { id: 'gauge', kind: 'monster', team: 'enemies', hp: 10 },
    ],
    initial: ['tester', 'gauge'],
    abilities: [{ id: 'entry', variables: { sample: 3 }, tasks: [{
      type: 'template', template: 'scalar-probe', args: compiled.args, targets: boundTarget.value, sourceRef: call.source,
    }] }],
    templates: [{ id: 'scalar-probe', parameters: compiled.parameters, tasks: [{
      type: 'damage', target: { kind: 'selected' }, amount: { kind: 'var', scope: 'template', name: 'amount' },
    }] }],
  });
  engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'entry', targets: ['e2'] });
  assert.equal(engine.run().kind, 'stalled');
  const [event] = engine.trace().filter(e => e.type === 'damage');
  assert.equal(event.data.amount, expected);
  assert.deepEqual(event.template.call, call.source);
  assert.equal(event.template.definition, undefined);
  return { call: call.source, sourceDefinition: definition.source, records: compiled.records, probeResult: event.data.amount };
}

const legacy = loadEvent('Chess_02_Groups.json').at('/AbilityList/18/OnAdd/0/DynamicValues');
const diagnostic = { code: 'unsupported-opcode', byteOffset: 2,
  source: { ...legacy.source, pointer: legacy.source.pointer + '/BonusLayer/PostfixExpr/OpCodes' } };
assert.throws(() => compileTemplateArguments(legacy, new Map([['BonusLayer', 'amount']])), error => {
  assert.equal(error.diagnostic?.code, diagnostic.code);
  assert.equal(error.diagnostic.byteOffset, diagnostic.byteOffset);
  assert.deepEqual(error.diagnostic.source, diagnostic.source);
  return true;
});

console.log(JSON.stringify({ revision, checks: samples.map(probe), diagnostic }, null, 2));
