import { expect, it } from 'vitest';
import remembrance from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { EntityDefinition, Fact, Step } from '../../src/battle/types.js';

function unit(id: string, speed: number, servant = false): EntityDefinition {
  return { id, profile: servant ? 'spirit' : id, name: id, level: 80, team: id === 'foe' ? 'enemy' : 'ally',
    slot: servant ? 2 : 1, ...(servant ? { summoner: 'owner' } : {}),
    energyMax: 100, initialEnergy: 0,
    stats: { hp: { mode: 'total', effective: 1000 }, spd: { mode: 'total', effective: speed },
      all_dmg: { mode: 'split', convertible: 0, converted: 0 } } };
}

function fixture(cone: number, opening: Step[], plan: (actor: string) => Step[] = () => [], otherSpeed?: number) {
  const build = remembrance.players.find(p => p.lightCone.id === cone) as PlayerData;
  const gear = composeEquipment({ ...build, id: 'owner', relicSets: [] });
  const entities = [unit('owner', 150), unit('spirit:1', 140, true), unit('foe', 50),
    ...(otherSpeed === undefined ? [] : [{ ...unit('other', otherSpeed), slot: 3 }])];
  return new BattleRuntime({
    id: 'memory-cones', version: '1', entities, points: 3, pointLimit: 5, opening,
    profiles: entities.map(({ profile: id }) => ({
      id, behaviors: id === 'owner' ? gear : [],
      skills: [{ id: 'test', name: 'test', category: 'basic', plan: (_, actor) => plan(actor) }],
    })),
  });
}

function facts(battle: BattleRuntime) {
  return battle.history().filter(e => e.kind === 'event').map(e => e.detail as Omit<Fact, 'modifier'> & { modifier?: string });
}

const loss = (target: string, amount = 10): Step => ({ kind: 'loseHp', source: target, target, amount });

it('冥花允许主人回合扣忆灵生命及反向扣血，同回合只施加一次，下一方自然回合重开', () => {
  const battle = fixture(23040, [], actor => [
    loss(actor === 'owner' ? 'spirit:1' : 'owner'), loss(actor), loss(actor),
  ]);
  for (const actor of ['owner', 'spirit:1']) {
    const { window } = battle.advance();
    expect(window?.actor).toBe(actor);
    battle.submit(window!.id, 'test');
  }
  expect(battle.advance().status).toBe('waiting');
  const flower = battle.snapshot().modifiers.find(m => m.key === 'netherbloom');
  expect(flower?.holder).toBe('owner');
  const observed = facts(battle).filter(e => e.kind === 'hpChanged' || e.modifier === flower!.id &&
    (e.kind === 'modifierAdded' || e.kind === 'modifierChanged'));
  expect(observed.map(e => e.kind === 'hpChanged' ? e.target : e.kind)).toEqual([
    'spirit:1', 'modifierAdded', 'owner', 'owner',
    'owner', 'modifierChanged', 'spirit:1', 'spirit:1',
  ]);
});

it.each([
  { turnOwner: 'owner', insertedActor: 'other', otherSpeed: 100, applies: true },
  { turnOwner: 'other', insertedActor: 'owner', otherSpeed: 200, applies: false },
])('冥花按 $turnOwner 的回合判断 $insertedActor 的插入能力', ({ turnOwner, insertedActor, otherSpeed, applies }) => {
  const battle = fixture(23040, [], actor => actor === turnOwner ? [{ kind: 'enqueue', request: {
    kind: 'ability', actor: insertedActor, label: '测试插入能力', phase: 'actionEnd', steps: [loss('spirit:1')],
  } }] : [], otherSpeed);
  const { window } = battle.advance();
  expect(window?.actor).toBe(turnOwner);
  battle.submit(window!.id, 'test');
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(facts(battle)).toContainEqual(expect.objectContaining({ kind: 'hpChanged', target: 'spirit:1',
    context: expect.objectContaining({ actor: insertedActor, turnActor: turnOwner }) }));
  expect(state.modifiers.some(({ key }) => key === 'netherbloom')).toBe(applies);
});

it('未眠尚未建立时首代忆灵死亡不回能', () => {
  const battle = fixture(23049, [loss('spirit:1', 1000)]);
  expect(battle.advance().status).toBe('waiting');
  expect(facts(battle).some(e => e.kind === 'entityDied' && e.target === 'spirit:1')).toBe(true);
  expect(facts(battle).filter(e => e.kind === 'energyChanged')).toEqual([]);
});

it('未眠由主人持有，已施技后两代忆灵死亡各回一次能量', () => {
  const battle = fixture(23049, [
    { kind: 'skillUse', use: { actor: 'spirit:1', skill: 'test', category: 'skill',
      gameplayType: 'servant', execute: () => [] } },
    loss('spirit:1', 1000),
    { kind: 'spawn', entity: unit('spirit:2', 140, true) },
    loss('spirit:2', 1000),
  ]);
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.modifiers.some(m => m.holder === 'owner' && m.key === 'nightfall')).toBe(true);
  expect(facts(battle).filter(e => e.kind === 'energyChanged').map(e => [e.actor, e.target, e.amount]))
    .toEqual([['spirit:1', 'owner', 8], ['spirit:2', 'owner', 8]]);
});
