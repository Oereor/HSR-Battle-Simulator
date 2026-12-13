import assert from 'node:assert/strict';
import { BattleRuntime, createScenarioDefinition } from '../../dist/headless/index.js';

function unit(id, team = 'ally', props = {}) {
  const stat = white => ({ white, mode: 'split', convertible: white, converted: 0 });
  return { id, profile: team, team, name: id, slot: 1, level: 80, energyMax: 100,
    stats: { hp: stat(1000), atk: stat(200), def: stat(400), spd: stat(team === 'ally' ? 100 : 80) }, ...props };
}
const servant = id => unit(id, 'ally', { summoner: 'owner', natural: false, slot: 2 });
const effect = (id, holder, props) => ({ kind: 'modifier',
  modifier: { id, key: id, name: id, holder, source: 'owner', ...props } });
const profile = id => ({ id, skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }] });
const scene = (opening, props) => ({ id: 'audit', version: '1', points: 3, pointLimit: 5,
  entities: [unit('owner'), unit('target', 'enemy')], profiles: ['ally', 'enemy'].map(profile), opening, ...props });
function run(definition) {
  const battle = new BattleRuntime(definition, { seed: 1 });
  const snapshot = battle.advance();
  assert.equal(snapshot.status, 'waiting', snapshot.diagnostic);
  return { battle, snapshot, facts: battle.history().filter(e => e.kind === 'event').map(e => e.detail) };
}
const cost = { kind: 'loseHp', source: 'owner', target: 'owner', amount: 1200, floor: 1 };
const heal = { kind: 'heal', source: 'owner', target: 'owner', amount: 1030 };
const extra = actor => ({ kind: 'enqueue', request: { kind: 'extra', actor, label: 'extra',
  steps: [{ kind: 'energy', entity: 'owner', amount: 2 }] } });
const a = run(scene([cost, heal, { kind: 'energy', entity: 'owner', amount: 120 },
  { kind: 'points', amount: 20 }, { kind: 'spawn', entity: servant('s1') },
  effect('parent', 's1'), effect('child', 'owner', { parent: 'parent' }),
  extra('s1'), { kind: 'depart', entity: 's1', reason: 'audit' },
  { kind: 'spawn', entity: servant('s2') }, effect('clock', 's2', { lifetime: { entity: 'owner', turns: 1 } }),
  extra('s2')]));
assert.deepEqual(a.facts.find(f => f.kind === 'healed').hp,
  { kind: 'healing', before: 1, after: 1000, requested: 1030, overflow: 31 });
assert.equal(a.facts.find(f => f.hp?.kind === 'cost').amount, -999);
assert.equal(a.snapshot.points, 5);
assert.equal(a.snapshot.entities[0].energy, 100);
assert.deepEqual(a.snapshot.modifiers.map(m => m.id), ['clock']);
assert.deepEqual(a.facts.filter(f => f.kind === 'extraTurnStarted').map(f => f.actor), ['s2']);
assert(!a.snapshot.queue.some(x => x.actor === 's1' || x.actor === 's2'));
console.log('HP, overflow, caps, dependent removal, generation and extra', a.snapshot.modifiers);
const wave = run(scene([{ kind: 'spawn', entity: servant('s1') }, extra('s1'),
  { kind: 'fixedDamage', source: 'owner', target: 'target', amount: 1000 }],
{ nextWaves: [{ entities: [unit('next', 'enemy')] }] }));
assert.equal(wave.snapshot.wave, 2);
assert.equal(wave.snapshot.entities.find(e => e.definition.id === 's1').hp, 1000);
console.log('wave', wave.facts.map(f => f.kind));
const bad = new BattleRuntime(scene([{ kind: 'batch', effects: [cost, { kind: 'points', amount: -10 }] }])).advance();
assert.equal(bad.status, 'blocked');
assert.equal(bad.entities[0].hp, 1000);

const demi = createScenarioDefinition('remembrance-moc').profiles.find(p => p.id === 'demiurge');
const clocks = ['owner','s1'].flatMap(entity => ['start','end'].map(boundary =>
  effect(entity + boundary, 's1', { lifetime: { entity, turns: 2, boundary, firstTurn: 99 } })));
const timed = run(scene([{ kind: 'spawn', entity: { ...servant('s1'), profile: demi.id } }, ...clocks,
  { kind: 'skillUse', use: { actor: 's1', skill: 'servant-skill', gameplayType: 'servant', category: 'extra', execute: () => [] } }],
{ profiles: [profile('ally'), profile('enemy'), demi] }));
console.log('Demiurge clock before 2, after', timed.snapshot.modifiers.map(m => [m.id, m.lifetime.turns]));

const shared = effect('alias', 'owner', { values: { n: 1 } });
const def = scene([shared]);
const { battle: left, snapshot } = run(def);
const { battle: right } = run(def);
const id = left.inspectionCheckpoints().at(-1).id;
const checkpoint = left.checkpoint(id);
snapshot.entities[0].hp = 1;
assert.equal(left.snapshot().entities[0].hp, 1000);
shared.modifier.values.n = 9;
console.log('mutated input: prior checkpoint, checkpoint reread, left, right',
  [checkpoint.snapshot, left.checkpoint(id).snapshot, left.snapshot(), right.snapshot()].map(s => s.modifiers[0].values.n));
const floor = run(scene([{ kind: 'spawn', entity: servant('s1') },
  effect('floor', 's1', { hpFloorRatio: 0.2 }),
  { kind: 'fixedDamage', source: 'target', target: 'owner', amount: 1000 }],
{ entities: [unit('owner'), unit('target', 'enemy'), unit('other', 'ally', { slot: 3 })] }));
console.log('summonerDeath with floor', floor.snapshot.entities.map(e => [e.definition.id, e.hp]));
const recorded = createScenarioDefinition('remembrance-moc');
for (const flat of [100, 1000000]) {
  const opening = [...recorded.opening, { kind: 'attack', attack: { actor: 'griffin', category: 'basic',
    label: 'lethal probe', element: 'wind', hits: [{ targets: ['evernight:evey:1'], flat, crit: false }] } }];
  const battle = new BattleRuntime({ ...recorded, opening }, { seed: 1 });
  const state = battle.advance();
  console.log('Evey hit', flat, state.status, state.diagnostic,
    state.entities.find(e => e.definition.profile === 'evey')?.hp, battle.history().slice(-7).map(e => [e.sequence, e.label]));
}
const griffin = recorded.profiles.find(p => p.id === 'griffin').skills[0];
for (const floor of [1, 3000]) {
  const target = 'evernight:evey:1';
  const opening = [...recorded.opening, { kind: 'loseHp', source: target, target, amount: 10000, floor },
    { kind: 'compute', run(view) {
      assert(griffin.legal(view, 'griffin'));
      assert(griffin.targets(view, 'griffin').some(x => x.id === target));
      return griffin.plan(view, 'griffin', target);
    } }];
  const battle = new BattleRuntime({ ...recorded, opening }, { seed: 1 });
  const state = battle.advance();
  console.log('Griffin', griffin.id, floor, state.status, state.diagnostic,
    state.entities.find(e => e.definition.id === target).hp, battle.history().slice(-1)[0].sequence);
}
for (const next of [false, true]) {
  const trigger = extra('owner');
  trigger.request.phase = 'waveEnd';
  const definition = scene([trigger, { kind: 'fixedDamage', source: 'owner', target: 'target', amount: 1000 }],
    next ? { nextWaves: [{ entities: [unit('next', 'enemy')] }] } : {});
  const s = new BattleRuntime(definition).advance();
  assert.equal(s.entities[0].energy, 2);
  assert.equal(s.requests.length, 0);
  console.log('waveEnd', next, 'wave', s.wave, 'energy', s.entities[0].energy, 'queued', s.requests.length);
}
const cast = recorded.entities.find(e => e.id === 'castorice');
for (const source of ['owner', 'different']) {
  const test = scene([{ ...cost, amount: 400, target: source, source }, { ...heal, source, target: source }], {
    entities: [cast, unit(source, 'ally', { slot: 2 }), unit('target', 'enemy')],
    profiles: [profile('ally'), profile('enemy'), recorded.profiles.find(p => p.id === 'castorice')],
  });
  const { facts } = run(test);
  console.log('synthetic provider', source, facts.filter(f => f.kind === 'resourceChanged').map(f => f.resource));
}
