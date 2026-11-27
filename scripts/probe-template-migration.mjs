import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compileTaskTemplateFragment, expectArray, SourceDocument, TaskTemplateSourceScope } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const revisionArg = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const revision = git('rev-parse', '--verify', '--end-of-options', revisionArg + '^{commit}').trim();
const documents = new Map();
function read(file, pointer) {
  if (!documents.has(file)) {
    documents.set(file, SourceDocument.parse(file, revision, git('show', revision + ':' + file), {
      numberMode: 'retain-lexemes', maxBytes: 32 * 1024 * 1024, maxNodes: 2_000_000,
    }));
  }
  return documents.get(file).at(pointer);
}

const publicFiles = git('ls-tree', '-r', '--name-only', revision, '--', 'Config/ConfigGlobalTaskListTemplate').trim().split('\n')
  .filter(file => file.endsWith('.json') && !file.endsWith('.layout.json'));
const containers = publicFiles.map(file => read(file, '/TaskListTemplate'));
const declarations = containers.flatMap(expectArray);
assert.equal(new Set(declarations.map(node => node.value.Name)).size, declarations.length);
const scope = new TaskTemplateSourceScope(containers);

const positive = [
  { source: read('Config/ConfigAbility/Monster/Monster_W2_Huanlong_00_Ability_IF.json',
    '/AbilityList/21/Modifiers/Monster_W2_Huanlong_00_IF_Break/_CallbackList/6/CallbackConfig/4'),
  bound: { kind: 'enemies' }, expected: ['e2', 'e3'] },
  { source: read('Config/ConfigAbility/Monster/Monster_W5_Gluttony_00_Ability.json', '/AbilityList/2/OnStart/0'),
    bound: { kind: 'self' }, expected: ['e1'] },
];

const checks = positive.map(({ source, bound, expected }) => {
  const boundName = source.value.ParamTarget.Alias;
  const compiled = compileTaskTemplateFragment(source, scope, {
    targetAliases: { [boundName]: bound, TemplateParamEntityList: { kind: 'selected' } },
    modifiers: { MCommon_MuteSpeed: 'probe-bright', MCommon_LockActionDelayChange: 'probe-low' },
  });
  assert.equal(compiled.templates.length, 1);
  const [template] = compiled.templates;
  assert.equal(template.sourceRef.file, 'Config/ConfigGlobalTaskListTemplate/GlobalTaskListTemplate.json');
  assert.equal(template.sourceRef.pointer, '/TaskListTemplate/52');
  const engine = new BattleEngine({
    entities: [
      { id: 'sender', kind: 'avatar', team: 'allies', hp: 10 },
      { id: 'receiver', kind: 'monster', team: 'enemies', hp: 10 },
    ],
    initial: ['sender', 'receiver', 'receiver'], templates: compiled.templates,
    abilities: [{ id: 'test', tasks: [compiled.call] }],
    modifiers: [{ id: 'probe-bright' }, { id: 'probe-low' }],
  });
  engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'test', targets: ['e3'] });
  assert.equal(engine.run().kind, 'stalled');
  const events = engine.trace().filter(event => event.type === 'modifierAdded');
  assert.deepEqual(events.map(event => event.target), [...expected, ...expected]);
  assert.deepEqual(events.map(event => event.sourceRef.pointer), [
    ...expected.map(() => '/TaskListTemplate/52/TaskList/0'), ...expected.map(() => '/TaskListTemplate/52/TaskList/1'),
  ]);
  for (const event of events) {
    assert.deepEqual(event.template.call, source.source);
    assert.deepEqual(event.template.definition, template.sourceRef);
    assert.equal(event.template.templateId, template.id);
  }
  return { call: source.source, definition: template.sourceRef, events: events.length, targets: expected,
    records: compiled.records };
});

const negative = [
  { node: read('Config/ConfigAbility/BattleEvent/Avatar_MissionBattleEvent60044_Ability.json', '/AbilityList/1/OnStart/23'),
    code: 'unsupported-type', suffix: '/ParamTarget/$type' },
  { node: read('Config/ConfigAbility/Avatar/Advanced/Avatar_Advanced_Jingliu_00_Ability.json', '/AbilityList/8/OnStart/11'),
    code: 'unsupported-field', suffix: '/DynamicValues' },
  { node: read('Config/Level/StageCommonTemplate.json', '/OnStartSequece/6/TaskList/2'),
    code: 'unsupported-field', suffix: '/TemplateParamSequences' },
].map(({ node, code, suffix }) => {
  const source = { ...node.source, pointer: node.source.pointer + suffix };
  assert.throws(() => compileTaskTemplateFragment(node, scope), error => {
    assert.equal(error.diagnostic?.code, code);
    assert.deepEqual(error.diagnostic.source, source);
    return true;
  });
  return { source, code };
});

console.log(JSON.stringify({ revision, publicFiles: publicFiles.length, declarations: declarations.length, checks, negative }, null, 2));
