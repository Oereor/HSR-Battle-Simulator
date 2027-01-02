import { expect, it } from 'vitest';
import { BattleRuntime, instantiateCharacter, type NormalizedCharacterBuild, type Result } from '../../src/index.js';
import type { BattleDefinition, DamageTrace, EntityDefinition } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const dan = 'dan-heng-permansor-terrae';
const poem = 'cyrene/earth-poem';
const empowered = 'dan-heng-dragon-empowered';
const companion = 'dan-heng-earth-companion';

function unwrap<T>(result: Result<T>) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function member(avatarId: number, key: string, slot: number, eidolon: number) {
  const points = avatarId === 1415 ? [1, 2, 3, 4, 7, 301, 302] : [1, 2, 3, 4, 7];
  const input: NormalizedCharacterBuild = {
    avatarId, key, level: 80, promotion: 6, form: 0, eidolon, exRankIds: [], relics: [],
    traces: points.map(point => ({ pointId: String(avatarId * 1000 + point), rawLevel: 1 })),
  };
  return unwrap(instantiateCharacter(input, slot, 6));
}

function scene(recruit = true, ranked = false) {
  const cyrene = member(1415, 'cyrene', 1, ranked ? 3 : 0);
  const support = member(1414, dan, 2, ranked ? 2 : 0);
  const value = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
  const enemy: EntityDefinition = { id: 'foe', name: 'foe', profile: 'foe', team: 'enemy', slot: 1, level: 80,
    natural: false, stats: { hp: value(10000000), atk: value(100), def: value(1000), spd: value(100) } };
  const definition: BattleDefinition = {
    id: 'earth-poem', version: '1', points: 3, pointLimit: 5,
    entities: [{ ...cyrene.entity, initialAgRatio: 0.25 }, { ...support.entity, initialAgRatio: 0 }, enemy,
      { ...enemy, id: 'ally', profile: 'ally', team: 'ally', slot: 3 }],
    profiles: [...cyrene.profiles, ...support.profiles, { id: enemy.id, skills: [] }, { id: 'ally', skills: [] }],
    opening: [
      ...cyrene.opening({ actor: 'cyrene', kind: 'passive' }),
      ...(recruit ? support.opening({ actor: dan, kind: 'technique' }) : []),
      ...[5000, 4000].map(hpShield => ({ kind: 'modifier' as const, modifier: {
        id: String(hpShield), holder: 'cyrene', source: dan, key: String(hpShield), name: 'other', hpShield,
      } })),
      { kind: 'counter', entity: dan, key: empowered, amount: 1 },
      { kind: 'counter', entity: 'cyrene', key: 'cyrene/recollection', amount: 24, set: true },
    ],
  };
  return definition;
}

function give(battle: BattleRuntime, move: string, target: string, ranked = false) {
  const first = battle.advance();
  battle.queueUltimate('cyrene', 'ultimate', first.window!.id);
  let state = continuePostActions(battle);
  for (let i = 0; i < 16 && !state.modifiers.some(m => m.key === poem); i++) {
    const window = state.window;
    if (!window) throw new Error(state.diagnostic ?? state.status);
    const actor = state.entities.find(m => m.definition.id === window.actor);
    const wanted = window.kind === 'target' ? target : actor?.definition.profile === 'demiurge' ? move : 'basic';
    battle.submit(window.id, window.options.find(option => option.id === wanted)?.id ?? window.options[0]!.id);
    state = continuePostActions(battle);
  }
  expect(state.modifiers.find(m => m.key === poem)).toMatchObject({ holder: dan, values: {
    damageBonus: ranked ? 0.144 : 0.12, shieldDamage: ranked ? 0.48 : 0.4, shieldMultiplier: 1.5,
  } });
  expect(state.modifiers.some(m => m.key === 'cyrene/gift' && m.holder === dan)).toBe(false);
  return state;
}

function remainingShield(battle: BattleRuntime) {
  return battle.snapshot().modifiers.find(m => m.holder === dan && m.key === 'dan-heng-shield')!.hpShield!;
}

it.each([
  [false, false, 1], [true, false, 2], [false, true, 1.5], [true, true, 3],
] as const)('multiplies only the new dragon grant with E2 %s and direct gift %s by %s', (ranked, direct, multiplier) => {
  const definition = scene(true, ranked);
  // Without a gift, let the dragon take its first natural turn before either character.
  const battle = new BattleRuntime(direct ? definition : {
    ...definition, entities: definition.entities.map(entity => ({ ...entity, initialAgRatio: 1 })),
  });
  if (direct) {
    const state = give(battle, 'skill', dan, ranked);
    battle.submit(state.window!.id, 'basic');
    battle.submit(battle.advance().window!.id, 'foe');
  }
  const after = continuePostActions(battle);
  expect(after.diagnostic).toBeUndefined();
  const attack = battle.inspect(dan).find(({ effective }) => effective.ref.stat === 'atk')!.effective.value;
  const opening = attack * 0.14 + 100;
  const grant = attack * 0.07 + 50;
  expect(remainingShield(battle) - opening).toBeCloseTo(grant * multiplier);
});

it('retains the skill shield cap when E2 and the direct gift enhance the same action', () => {
  const battle = new BattleRuntime(scene(true, true));
  const state = give(battle, 'skill', dan, true);
  const opening = remainingShield(battle);
  battle.submit(state.window!.id, 'skill');
  battle.submit(battle.advance().window!.id, 'cyrene');
  const after = continuePostActions(battle);
  expect(after.diagnostic).toBeUndefined();
  // Two skill grants plus the boosted dragon would reach 3.5 skill grants before capping.
  expect(remainingShield(battle)).toBeCloseTo(opening * 3);
});

it('applies the poem before recruitment while gifting a different party member', () => {
  const battle = new BattleRuntime(scene(false));
  const initial = give(battle, 'skill', 'ally');
  expect(initial.modifiers.some(m => m.key === 'cyrene/gift' && m.holder === 'ally')).toBe(true);
  expect(initial.modifiers.some(m => m.key === companion || m.key === poem + '/free')).toBe(false);
  expect(initial.window?.actor).toBe(dan);
  battle.submit(initial.window!.id, 'skill');
  battle.submit(battle.advance().window!.id, 'ally');
  const recruited = battle.advance();
  expect(recruited.modifiers.filter(m => m.key === companion).map(m => m.holder)).toEqual(['ally']);
  expect(recruited.entities.find(m => m.definition.id === dan)!.counters[poem + '/count']).toBe(3);
});

it.each([['basic', false], ['skill', false], ['skill', true]] as const)(
  'applies the earth poem through Demiurge %s with ranked builds %s', (move, ranked) => {
    const definition = scene(true, ranked);
    const battle = new BattleRuntime(definition);
    battle.advance();
    const original = remainingShield(battle);
    let state = give(battle, move, dan, ranked);
    expect(state.modifiers.find(m => m.key === companion)?.holder).toBe('cyrene');
    expect(battle.inspectEntity('cyrene').effects.find(effect => effect.key === companion)?.values)
      .toContainEqual(expect.objectContaining({ label: 'all_dmg', value: ranked ? 0.144 : 0.12 }));
    const direct = move === 'skill';
    expect(state.window?.actor, state.diagnostic).toBe(dan);
    const dragon = state.entities.find(unit => unit.definition.summoner === dan)!;
    expect(dragon.ag).toBe(direct ? 0 : 10000);
    if (direct) {
      battle.submit(state.window!.id, 'basic');
      battle.submit(battle.advance().window!.id, 'foe');
      state = continuePostActions(battle);
      expect(state.diagnostic).toBeUndefined();
    }
    const counters = state.entities.find(m => m.definition.id === dan)!.counters;
    expect(counters[empowered]).toBe(1);
    expect(counters[poem + '/count']).toBe(direct ? 2 : 3);
    expect(remainingShield(battle)).toBeCloseTo(original * (ranked ? 2.5 : direct ? 1.75 : 1));
    const extras = battle.history().filter(m => m.kind === 'damage').map(m => m.detail as DamageTrace)
      .filter(m => m.actor === 'cyrene' && m.damageKind === 'additional' && m.result.base.damage === (ranked ? 2400 : 2000));
    expect(extras).toHaveLength(direct ? 1 : 0);
    if (!direct) {
      battle.submit(state.window!.id, 'skill');
      const target = battle.advance().window!;
      battle.submit(target.id, dan);
      state = battle.advance();
      expect(state.modifiers.filter(m => m.key === companion).map(m => m.holder)).toEqual([dan]);
    }
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(state);
  });
