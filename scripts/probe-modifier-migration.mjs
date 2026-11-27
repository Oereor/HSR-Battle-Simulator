import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { BattleEngine, compileModifierTaskFragment, SourceDocument } from '../dist/src/index.js';

const root = resolve(process.argv[2] ?? '../TurnBasedGameData');
const revisionArg = process.argv[3] ?? '25cf028e97b54a640c674bd8ce0c8a4d65805c8d';
const revision = execFileSync('git', ['-C', root, 'rev-parse', '--verify', '--end-of-options', revisionArg + '^{commit}'],
  { encoding: 'utf8' }).trim();
const maxBytes = 32 * 1024 * 1024;
const documents = new Map();

function read(file, pointer) {
  if (!documents.has(file)) {
    const content = execFileSync('git', ['-C', root, 'show', revision + ':' + file], { encoding: 'utf8', maxBuffer: maxBytes });
    documents.set(file, SourceDocument.parse(file, revision, content, { numberMode: 'retain-lexemes', maxBytes }));
  }
  return documents.get(file).at(pointer);
}

const avatar = 'Config/ConfigAbility/Avatar/Avatar_Robin_00_Ability.json';
const shared = 'Config/ConfigGlobalModifier/GlobalModifier_Common_Specific.json';
const equipment = 'Config/ConfigAbility/Equip/Equip40.json';
const monster = 'Config/ConfigAbility/Monster/Monster_W2_Beast02_01_Ability.json';
const convertedSources = [
  {
    add: read(avatar, '/AbilityList/4/OnStart/1'),
    remove: read(equipment, '/AbilityList/6/Modifiers/MEquip_23053_Sub01_LevelEntity/_CallbackList/2/CallbackConfig/0/SuccessTaskList/0'),
  },
  {
    add: read(shared, '/ModifierMap/StanceBreakState/_CallbackList/2/CallbackConfig/0'),
    remove: read(monster, '/GlobalModifiers/MMonster_W2_Beast02_01_ActivityTelevision_HitMark1/_CallbackList/1/CallbackConfig/0'),
  },
];

const unsupported = [
  { node: read(avatar, '/AbilityList/4/OnStart/2'), field: 'LifeTime' },
  { node: read(shared, '/ModifierMap/StanceBreakState/_CallbackList/0/CallbackConfig/0'), field: 'AliveOnly' },
  {
    node: read('Config/ConfigAbility/Monster/Monster_W5_Painter_00_Ability.json',
      '/GlobalModifiers/MMonster_W5_Painter_00_Inferno/_CallbackList/9/CallbackConfig/0/SuccessTaskList/0'),
    field: 'MuteVisualStateRecover',
  },
].map(({ node, field }) => {
  const source = { ...node.source, pointer: node.source.pointer + '/' + field };
  assert.throws(() => compileModifierTaskFragment(node), error => {
    assert.equal(error.diagnostic?.code, 'unsupported-field');
    assert.deepEqual(error.diagnostic.source, source);
    return true;
  });
  return { source, code: 'unsupported-field' };
});

function probe({ add, remove }) {
  const mark = '::probe::mark';
  const sourceName = add.value.ModifierName.Value;
  const alias = add.value.TargetType.Alias;
  assert.throws(() => compileModifierTaskFragment(add), error => {
    assert.equal(error.diagnostic?.code, 'missing-symbol');
    assert.equal(error.diagnostic.source.pointer, add.source.pointer + '/ModifierName/Value');
    return true;
  });
  const addition = compileModifierTaskFragment(add, {
    modifiers: { [sourceName]: mark }, targetAliases: { [alias]: { kind: 'selected' } },
  });
  const removal = compileModifierTaskFragment(remove);
  assert.equal(addition.status, 'converted');
  assert.equal(removal.status, 'converted');
  const engine = new BattleEngine({
    entities: [
      { id: 'sender', kind: 'avatar', team: 'allies', hp: 10 },
      { id: 'receiver', kind: 'monster', team: 'enemies', hp: 10 },
    ],
    initial: ['sender', 'sender', 'receiver'],
    abilities: [{ id: 'attach', tasks: [addition.value] }, { id: 'release', tasks: [{ type: 'setPhase', phase: 'released' }] }],
    modifiers: [{
      id: mark,
      onCreate: [{ type: 'shield', target: { kind: 'modifierOwner' }, amount: { kind: 'literal', value: 2 }, ownedByModifier: true }],
      callbacks: [{ event: 'phaseChanged', when: { kind: 'isEventActor', target: { kind: 'modifierSource' } }, tasks: [removal.value] }],
    }],
  });
  for (const actor of ['e1', 'e2']) engine.request({ kind: 'insertAbility', actor, ability: 'attach', targets: ['e3'] });
  assert.equal(engine.run().kind, 'stalled');
  const before = engine.snapshot();
  assert.deepEqual(before.modifiers.map(({ owner, source }) => [owner, source]), [['e3', 'e1'], ['e3', 'e2']]);
  assert.equal(before.entities[2].health.shield, 4);
  engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'release' });
  assert.equal(engine.run().kind, 'stalled');
  const after = engine.snapshot();
  assert.deepEqual(after.modifiers.map(({ id }) => id), [before.modifiers[1].id]);
  assert.equal(after.entities[2].health.shield, 2);
  const added = engine.trace().filter(e => e.type === 'modifierAdded');
  assert.deepEqual(added.map(e => e.sourceRef), [add.source, add.source]);
  const removed = engine.trace().filter(e => e.type === 'modifierRemoved');
  assert.deepEqual(removed.map(e => [e.modifierId, e.sourceRef]), [[before.modifiers[0].id, remove.source]]);
  return { sources: [add.source, remove.source], records: [...addition.records, ...removal.records],
    added: added.length, removed: removed.length, remainingShield: after.entities[2].health.shield };
}

console.log(JSON.stringify({ revision, checks: convertedSources.map(probe), unsupported }, null, 2));
