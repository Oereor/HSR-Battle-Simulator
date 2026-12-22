import { describe, expect, it } from 'vitest';
import { acceptancePreset } from '../../src/index.js';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { sparxieOpening, sparxieProfile } from '../../src/battle/profiles/allies/sparxie.js';
import { instant, punchline } from '../../src/battle/profiles/elation.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, ElationDamageTrace, Step } from '../../src/battle/types.js';

const data = scene.players.find(p => p.avatarId === 1501)! as PlayerData;
const actor = data.id;
const template = acceptancePreset('elation-moc').configuration.party.find(entry => entry.build.avatarId === 1501)!.build;
function build(eidolon: number): PlayerData {
  const result = resolveSkills({ ...template, eidolon });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return { ...data, ...result.value.player };
}

function setup(points: number, opening: Step[] = [], player = data) {
  const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
  const stats = { hp: split(500000), def: split(500), spd: split(100), atk: split(2500), crit_dmg: { mode: 'split' as const, converted: 0, convertible: 0.5 }, elation_dmg: { mode: 'split' as const, converted: 0, convertible: 0 } };
  const definition: BattleDefinition = { id: 'sparxie', version: '1', points, pointLimit: 5, opening,
    entities: [
      { id: actor, profile: actor, name: actor, slot: 1, team: 'ally', level: 80, path: 'Elation', stats,
        initialAgRatio: 0, energyMax: 160 },
      { id: 'enemy', profile: 'enemy', name: 'enemy', slot: 1, team: 'enemy', level: 80, stats },
    ],
    profiles: [sparxieProfile(player), { id: 'enemy', skills: [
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

  it('E4 applies Elation before ultimate damage and adds five points', () => {
    const samples = [3, 4].map(eidolon => {
      const player = build(eidolon);
      const battle = setup(3, [{ kind: 'energy', entity: actor, amount: 160 }], player);
      const window = battle.advance().window!;
      battle.queueUltimate(actor, 'ultimate', window.id);
      const state = battle.advance();
      expect(state.diagnostic).toBeUndefined();
      const hit = battle.history().find(e => e.kind === 'damage' && e.label === player.skills.ultimate!.name)?.detail as DamageTrace;
      const buff = state.modifiers.find(modifier => modifier.key === 'sparxie-rank04');
      expect(buff?.lifetime?.turns).toBe(eidolon === 4 ? 3 : undefined);
      return { points: state.fieldResources?.[punchline], damage: hit.result.base.damage, ratio: player.skills.ultimate!.params[2]! };
    });
    expect(samples[1]!.points! - samples[0]!.points!).toBe(5);
    expect(samples[1]!.damage - samples[0]!.damage).toBeCloseTo(2500 * 0.36 * samples[1]!.ratio);
  });

  it.each([0, 1, 19, 20, 100])('E6 caps total bounces at 40 with %i effective points', effectivePunchline => {
    for (const eidolon of [5, 6]) {
      const player = build(eidolon);
      const battle = setup(3, [{ kind: 'fieldResource', key: punchline, amount: effectivePunchline },
        { kind: 'enqueue', request: { kind: 'ability', actor, skill: 'elation', label: 'test elation' } },
      ], player);
      const state = battle.advance();
      expect(state.diagnostic).toBeUndefined();
      const hits = battle.history().filter(e => e.kind === 'damage' && e.label === player.skills.elation!.name)
        .map(event => event.detail as ElationDamageTrace);
      expect(hits).toHaveLength(1 + (eidolon === 6 ? Math.min(40, 20 + effectivePunchline) : 20));
      expect(hits.every(hit => hit.result.effectivePunchline === effectivePunchline)).toBe(true);
      expect(hits[0]!.result.resistance.penetration).toBeCloseTo(
        Math.min(effectivePunchline * 0.015, 0.15) + (eidolon === 6 ? 0.2 : 0));
    }
  });

  it('E3/E5 read the effective levels of the enhanced attack, gifts and Elation damage', () => {
    const e2 = build(2);
    const e3 = build(3);
    const e5 = build(5);
    for (const [key, delta] of [['basic', 1], ['enhancedBasic', 1], ['skill', 2], ['enhancedSkill', 2], ['elation', 1]] as const) {
      expect(e3.skills[key]!.level).toBe(e2.skills[key]!.level! + delta);
    }
    for (const [key, delta] of [['ultimate', 2], ['talent', 2], ['elation', 1]] as const) {
      expect(e5.skills[key]!.level).toBe(e3.skills[key]!.level! + delta);
    }
    for (const player of [e2, e3, e5]) {
      const battle = setup(1, [{ kind: 'modifier', modifier: { id: 'echo', key: 'elation/echo', name: '好活当赏',
        holder: actor, source: actor, stacks: 10 } }], player);
      battle.submit(battle.advance().window!.id, 'skill');
      battle.submit(battle.advance().window!.id, 'yes');
      battle.submit(battle.advance().window!.id, 'enemy');
      expect(battle.advance().diagnostic).toBeUndefined();
      const shots = battle.history().filter(event => event.kind === 'damage' && event.label === player.skills.enhancedBasic!.name);
      const ordinary = shots[0]!.detail as DamageTrace;
      expect(ordinary.result.base.damage).toBeCloseTo(2500 * (player.skills.enhancedBasic!.params[0]! + player.skills.enhancedSkill!.params[3]!));
      expect(shots.slice(1).map(event => (event.detail as ElationDamageTrace).result.skillMultiplier)).toEqual([
        player.skills.talent!.params[2], player.skills.talent!.params[0],
      ]);
      const performance = setup(1, [{ kind: 'enqueue', request: { kind: 'ability', actor, skill: 'elation', label: 'test' } }], player);
      performance.advance();
      const hit = performance.history().find(event => event.kind === 'damage')!.detail as ElationDamageTrace;
      expect(hit.result.skillMultiplier).toBe(player.skills.elation!.params[1]);
    }
  });
});

function gain(): Step {
  return { kind: 'fieldResource', key: punchline, amount: 10 };
}
