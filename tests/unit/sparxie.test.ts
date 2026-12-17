import { describe, expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { sparxieOpening, sparxieProfile } from '../../src/battle/profiles/allies/sparxie.js';
import { instant, punchline } from '../../src/battle/profiles/elation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, Step } from '../../src/battle/types.js';

const data = scene.players.find(p => p.avatarId === 1501)! as PlayerData;
const actor = data.id;
function setup(points: number, opening: Step[] = []) {
  const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
  const stats = { hp: split(500000), def: split(500), spd: split(100), atk: split(2500), crit_dmg: { mode: 'split' as const, converted: 0, convertible: 0.5 }, elation_dmg: { mode: 'split' as const, converted: 0, convertible: 0 } };
  const definition: BattleDefinition = { id: 'sparxie', version: '1', points, pointLimit: 5, opening,
    entities: [
      { id: actor, profile: actor, name: actor, slot: 1, team: 'ally', level: 80, path: 'Elation', stats,
        initialAgRatio: 0, energyMax: 160 },
      { id: 'enemy', profile: 'enemy', name: 'enemy', slot: 1, team: 'enemy', level: 80, stats },
    ],
    profiles: [sparxieProfile(data), { id: 'enemy', skills: [
      { id: 'wait', name: 'wait', category: 'basic', plan: () => [] },
    ] }] };
  return new BattleRuntime(definition, { mode: 'observed' });
}

describe('Sparxie', () => {
  it('does not expose internal skills or permit unpaid streaming', () => {
    const battle = setup(0);
    const first = battle.advance();
    expect(first.diagnostic).toBeUndefined();
    const input = first.window!;
    expect(input.options.map(o => o.id)).toEqual(['basic']);
    expect(() => battle.submit(input.id, 'skill')).toThrow();
    expect(battle.advance().window).toEqual(input);
  });

  it('pays with a token before team points and rejects an invalid continuation', () => {
    const battle = setup(0, [{ kind: 'counter', entity: actor, key: 'sparxie/explosion', amount: 1 }]);
    battle.submit(battle.advance().window!.id, 'skill');
    const result = battle.advance();
    expect(result.diagnostic).toBeUndefined();
    const gift = result.window!;
    expect(gift.kind).toBe('decision');
    for (const invalid of ['enemy', 'continue', 'skill', 'invalid']) {
      expect(() => battle.submit(gift.id, invalid)).toThrow();
      expect(battle.snapshot()).toEqual(result);
    }
    battle.submit(gift.id, 'no');
    const next = battle.advance();
    expect(next.fieldResources?.[punchline]).toBe(1);
    expect(next.entities[0]?.counters['sparxie/explosion']).toBe(0);
    expect(next.modifiers.find(m => m.key === 'explosion-crit')?.stacks).toBe(1);
    expect(next.window?.options.map(o => o.id)).toEqual(['enemy']);
    expect(() => battle.submit(next.window!.id, 'continue')).toThrow();
    expect(battle.advance()).toEqual(next);
    battle.submit(next.window!.id, 'enemy');
    expect(battle.advance().points).toBe(1);
    expect(battle.history().filter(e => e.label === 'pointsSpent')).toHaveLength(1);
    expect(battle.history().filter(e => e.kind === 'damage')).toHaveLength(1);
  });

  it('forces the seventh gift after six minors without a random branch or second skill use', () => {
    const battle = setup(3, [...sparxieOpening(data),
      { kind: 'counter', entity: actor, key: 'sparxie/explosion', amount: 2 }]);
    battle.submit(battle.advance().window!.id, 'skill');
    for (let i = 0; i < 6; i++) {
      battle.submit(battle.advance().window!.id, 'no');
      battle.submit(battle.advance().window!.id, 'continue');
    }
    const next = battle.advance();
    expect(next.points).toBe(2);
    expect(next.fieldResources?.[punchline]).toBe(8);
    expect(next.window?.options.map(o => o.id)).toEqual(['enemy', 'continue']);
    expect(battle.history().filter(e => e.label === 'pointsSpent')).toHaveLength(7);
    expect(battle.history().filter(e => e.label === 'skillStarted')).toHaveLength(1);
  });

  it('uses the active ascension level and echoes for an extra grand prize payout', () => {
    const battle = setup(1, [
      { kind: 'modifier', modifier: { id: 'arrival', name: '升格', key: 'aha-arrival', source: actor, holder: actor,
        values: { ascension: 2 } } },
      { kind: 'modifier', modifier: { id: 'echo', name: '绝活共赏', key: 'elation/echo', source: actor, holder: actor,
        stacks: 140 } },
    ]);
    battle.submit(battle.advance().window!.id, 'skill');
    battle.submit(battle.advance().window!.id, 'yes');
    expect(battle.advance().fieldResources?.[punchline]).toBe(14);
  });

  it('triggers E1 and E2 only after the instant settles', () => {
    const battle = setup(0, [gain(), instant([{ actor, skill: 'elation', priority: 1 }])]);
    const after = battle.advance();
    expect(after.fieldResources?.[punchline]).toBe(6);
    expect(after.entities[0]?.counters['sparxie/explosion']).toBe(4);
    expect(battle.history().filter(e => e.kind === 'damage')).toHaveLength(21);
  });
});

function gain(): Step {
  return { kind: 'fieldResource', key: punchline, amount: 10 };
}
