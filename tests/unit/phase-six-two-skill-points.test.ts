import { expect, it } from 'vitest';
import { archerProfile } from '../../src/battle/profiles/allies/archer.js';
import { cerydraProfile, train } from '../../src/battle/profiles/allies/cerydra.js';
import { sparklePassive, sparkleProfile } from '../../src/battle/profiles/allies/sparkle.js';
import { buff } from '../../src/battle/profiles/queries.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { DamageTrace, EntityDefinition, EntityProfile, Fact, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

function player(avatarId: number, eidolon: number, form = 0, rawLevel = 1): PlayerData {
  const prefix = form === 1 ? 11306 : avatarId;
  const resolved = resolveSkills({ key: `test-${avatarId}`, avatarId, form, eidolon, level: 80, promotion: 6,
    exRankIds: [], relics: [], traces: [1, 2, 3, 4, 7].map(index => ({
      pointId: `${prefix}00${index}`, rawLevel: index === 7 ? 1 : rawLevel,
    })),
  });
  if (!resolved.ok) throw new Error(JSON.stringify(resolved.diagnostics));
  return { ...resolved.value.player, properties: [], stats: {}, relics: [], relicSets: [] };
}

const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
const total = (effective: number) => ({ mode: 'total' as const, effective });

function unit(id: string, team: 'ally' | 'enemy', slot: number, natural = false): EntityDefinition {
  return { id, name: id, team, slot, profile: id, natural, initialAgRatio: 0, level: 80,
    stats: { hp: split(100000), spd: split(100), atk: split(1000), def: split(500),
      crit_rate: total(0), crit_dmg: { mode: 'split', convertible: 0.5, converted: 0 }, sp_rate: total(0.5) },
  };
}

function fixture(data: PlayerData, profile: EntityProfile, opening: readonly Step[] = [], points = 3,
  ownerActs = true, pointLimit = 5) {
  const actor = { ...unit(data.id, 'ally', 1, ownerActs), energyMax: data.energyMax!, initialEnergy: data.energyMax! };
  const partner = { ...unit('partner', 'ally', 2, !ownerActs), energyMax: 120, initialEnergy: 0 };
  const enemy = { ...unit('target', 'enemy', 1), resistances: { quantum: 0.2 }, weaknesses: ['quantum' as const] };
  return new BattleRuntime({ id: 'phase-six-two-skill-points', version: 'test', points, pointLimit, opening,
    entities: [actor, partner, enemy], profiles: [profile, { id: enemy.id, skills: [] }, { id: partner.id, skills: [{
      id: 'skill', name: '伙伴战技', category: 'skill', pay: () => [{ kind: 'points', actor: partner.id, amount: -1 }],
      plan: () => [{ kind: 'attack', attack: { actor: partner.id, category: 'skill', element: 'wind', label: '伙伴战技',
        hits: [{ targets: [enemy.id], flat: 100, crit: false }],
      } }],
    }] }],
  });
}

function damage(battle: BattleRuntime, label: string): DamageTrace[] {
  return battle.history().filter(row => row.kind === 'damage' && row.label === label).map(row => row.detail as DamageTrace);
}

function play(battle: BattleRuntime, skill: string, target?: string) {
  const window = continuePostActions(battle).window!;
  expect(window.kind).toBe('skill');
  battle.submit(window.id, skill);
  const next = battle.advance();
  if (target !== undefined) {
    expect(next.window?.kind).toBe('target');
    battle.submit(next.window!.id, target);
  }
  return continuePostActions(battle);
}

function ultimate(battle: BattleRuntime, owner: string, target?: string) {
  battle.queueUltimate(owner, 'ultimate', continuePostActions(battle).window!.id);
  if (target !== undefined) {
    const window = battle.advance().window!;
    expect(window.kind).toBe('target');
    battle.submit(window.id, target);
  }
  return continuePostActions(battle);
}

it.each([0, 1, 2, 3, 4, 5, 6])('Archer E%i debuffs before the first ultimate hit and upgrades the damage at its gated ranks', eidolon => {
  const data = player(1015, eidolon, 0, 2);
  const battle = fixture(data, archerProfile(data));
  ultimate(battle, data.id, 'target');
  const hits = damage(battle, data.skills.ultimate!.name!);
  expect(hits).toHaveLength(15);
  expect(hits[0]!.result.resistance.reduction).toBe(eidolon >= 2 ? 0.2 : 0);
  expect(hits.at(-1)!.result.boost.multiplier).toBe(eidolon >= 4 ? 2.5 : 1);
  expect(data.skills.ultimate!.level).toBe(eidolon >= 5 ? 4 : 2);
  expect(hits[0]!.result.base.damage).toBeCloseTo(1000 * data.skills.ultimate!.params[0]! * 0.04);
});

it.each([5, 6])('Archer E%i uses the effective skill level and gates the natural-turn refund and fourth arrow', eidolon => {
  const data = player(1015, eidolon, 0, 2);
  const battle = fixture(data, archerProfile(data), [], 10, true, 12);
  const opening = continuePostActions(battle);
  expect(opening.points).toBe(eidolon >= 6 ? 11 : 10);
  battle.submit(opening.window!.id, 'skill');
  for (let arrow = 0; arrow < 4; arrow++) {
    const target = continuePostActions(battle).window!;
    expect(target.kind).toBe('target');
    battle.submit(target.id, 'target');
  }
  const end = continuePostActions(battle).window!;
  battle.submit(end.id, 'end');
  continuePostActions(battle);
  const hits = damage(battle, data.skills.skill!.name!);
  expect(data.skills.skill!.level).toBe(4);
  expect(hits).toHaveLength(4);
  expect(hits[0]!.result.base.damage).toBeCloseTo(1000 * data.skills.skill!.params[0]!);
  expect(hits[3]!.result.boost.sum).toBeCloseTo(data.skills.skill!.params[1]! * (eidolon >= 6 ? 3 : 2));
  expect(hits[3]!.result.defense.ignore).toBe(eidolon >= 6 ? 0.2 : 0);
});

it('Archer E6 grants one point at a natural turn start and none at an independent extra turn start', () => {
  const data = player(1015, 6);
  const battle = fixture(data, archerProfile(data), [{ kind: 'enqueue', request: {
    actor: data.id, kind: 'extra', label: '测试额外回合', steps: [{ kind: 'counter', entity: data.id, key: 'observed-extra', amount: 1 }],
  } }]);
  expect(continuePostActions(battle).points).toBe(4);
  const events = battle.history().filter(entry => entry.kind === 'event').map(entry => entry.detail as Fact);
  const extra = events.findIndex(event => event.kind === 'extraTurnStarted' && event.actor === data.id);
  const natural = events.findIndex(event => event.kind === 'turnStarted' && event.actor === data.id);
  const refund = events.findIndex(event => event.kind === 'pointsGained' && event.actor === data.id);
  expect(extra).toBeGreaterThanOrEqual(0);
  expect(natural).toBeGreaterThan(extra);
  expect(refund).toBeGreaterThan(natural);
  expect(events.filter(event => event.kind === 'pointsGained' && event.actor === data.id)).toHaveLength(1);
});

it.each([0, 1, 2, 3, 4, 5, 6])('Sparkle E%i applies the gated speed, Cipher attack and Illusion defense contributions', eidolon => {
  const data = player(1306, eidolon, 1, 2);
  const battle = fixture(data, sparkleProfile(data), sparklePassive(data), 5, false);
  const opening = continuePostActions(battle);
  expect(opening.pointLimit).toBe(data.skills.talent!.params[2]! + 5 + (eidolon >= 4 ? 1 : 0));
  expect(battle.inspectEntity(data.id).attributes.find(row => row.effective.ref.stat === 'spd')?.effective.value)
    .toBeCloseTo(eidolon >= 1 ? 115 : 100);
  const after = ultimate(battle, data.id);
  expect(after.modifiers.some(row => row.key === 'dreamfish')).toBe(false);
  expect(battle.inspectEntity('partner').attributes.find(row => row.effective.ref.stat === 'atk')?.effective.value)
    .toBeCloseTo(eidolon >= 1 ? 1400 : 1000);
  expect(after.entities.find(row => row.definition.id === data.id)!.counters['stored-points'])
    .toBe(data.skills.ultimate!.params[1]! + (eidolon >= 4 ? 1 : 0) - (opening.pointLimit - opening.points));
  play(battle, 'skill');
  play(battle, 'skill');
  expect(damage(battle, '伙伴战技').map(hit => hit.result.defense.reduction))
    .toEqual(eidolon >= 2 ? [0.1, 0.2] : [0, 0]);
});

it.each([5, 6])('Sparkle E%i grants Dreamfish at the chosen target and resamples eligible allies on the next cast', eidolon => {
  const data = player(1306, eidolon, 1, 2);
  const profile = sparkleProfile(data);
  const battle = fixture(data, { ...profile, skillUse: [{ id: 'test-crit-change', after(view, use) {
    return use.actor === data.id && use.skill === 'skill' && use.target === 'partner'
      ? [buff(view, data.id, 'test-current-crit', '测试暴伤变动', data.id, [{ stat: 'crit_dmg', amount: 0.4 }])] : [];
  } }] }, sparklePassive(data));

  play(battle, 'skill', data.id);
  const distinct = play(battle, 'skill', 'partner');
  const initial = distinct.modifiers.filter(row => row.key === 'dreamfish');
  expect(initial.map(row => [row.holder, row.lifetime?.turns])).toEqual([['sparkle', 1], ['partner', 2]]);
  const coefficient = data.skills.skill!.params[0]! + (eidolon >= 6 ? 0.3 : 0);
  expect(initial[0]!.values?.critDamage).toBeCloseTo(coefficient * 0.5 + data.skills.skill!.params[1]!);

  const spread = ultimate(battle, data.id).modifiers.filter(row => row.key === 'dreamfish');
  expect(spread.map(row => [row.holder, row.lifetime?.turns]))
    .toEqual(eidolon >= 6 ? [['sparkle', 2], ['partner', 2]] : [['sparkle', 1], ['partner', 2]]);
  if (eidolon < 6) return;
  const refreshed = coefficient * 0.9 + data.skills.skill!.params[1]!;
  expect(spread.every(row => Math.abs((row.values?.critDamage ?? 0) - refreshed) < 1e-10)).toBe(true);
  const propagated = play(battle, 'skill', 'partner').modifiers.filter(row => row.key === 'dreamfish');
  expect(propagated.map(row => row.id)).toEqual(spread.map(row => row.id));
  expect(propagated.every(row => row.lifetime?.turns === 2 &&
    Math.abs((row.values?.critDamage ?? 0) - refreshed) < 1e-10)).toBe(true);
});

it.each([0, 1, 2, 3, 4, 5, 6])('Cerydra E%i grants fixed energy and keeps Merit damage and pursuit tied to the holder', eidolon => {
  const data = player(1412, eidolon, 0, 2);
  const battle = fixture(data, cerydraProfile(data), [{ kind: 'compute', run: view => train(view, data, 'partner') }], 5, false);
  const opening = continuePostActions(battle);
  expect(opening.entities.find(row => row.definition.id === 'partner')?.energy).toBe(eidolon >= 1 ? 2 : 0);
  ultimate(battle, data.id);
  expect(damage(battle, data.skills.ultimate!.name!)[0]!.result.base.damage)
    .toBeCloseTo(1000 * (data.skills.ultimate!.params[0]! + (eidolon >= 4 ? 2.4 : 0)));
  expect(damage(battle, data.skills.ultimate!.name!)[0]!.result.boost.multiplier).toBeCloseTo(eidolon >= 2 ? 2.6 : 1);
  play(battle, 'skill');
  expect(damage(battle, '伙伴战技')[0]!.result.defense.ignore).toBe(eidolon >= 1 ? 0.16 : 0);
  const pursuit = damage(battle, '军功·附加伤害');
  expect(pursuit).toHaveLength(1);
  expect(pursuit[0]!.result.base.damage).toBeCloseTo(1000 * (data.skills.talent!.params[2]! + (eidolon >= 6 ? 3 : 0)));
  expect(pursuit[0]!.result.resistance.penetration).toBe(eidolon >= 6 ? 0.2 : 0);
});

it('uses the additional E1 defense ignore for Skill only while the Merit holder has Peerage', () => {
  const data = player(1412, 1);
  const battle = fixture(data, cerydraProfile(data), [
    { kind: 'compute', run: view => train(view, data, 'partner') },
    { kind: 'modifier', modifier: { id: 'peerage', key: 'peerage', name: '爵位', source: data.id, holder: 'partner' } },
  ], 5, false);
  play(battle, 'skill');
  expect(damage(battle, '伙伴战技')[0]!.result.defense.ignore).toBeCloseTo(0.36);
  expect(damage(battle, '军功·附加伤害')[0]!.result.defense.ignore).toBe(0);
});

it('removes E2 transferred bonuses when Cerydra gives Merit to herself', () => {
  const data = player(1412, 2);
  const battle = fixture(data, cerydraProfile(data), [
    { kind: 'compute', run: view => train(view, data, 'partner') },
    { kind: 'compute', run: view => train(view, data, data.id) },
  ], 5, false);
  ultimate(battle, data.id);
  expect(damage(battle, data.skills.ultimate!.name!)[0]!.result.boost.multiplier).toBeCloseTo(1.4);
  play(battle, 'skill');
  expect(damage(battle, '伙伴战技')[0]!.result.boost.multiplier).toBe(1);
  expect(damage(battle, '军功·附加伤害')).toHaveLength(1);
});
