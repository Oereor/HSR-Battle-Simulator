import { expect, it } from 'vitest';
import { composeBuild, ProfileRegistry } from '../../src/battle/composition.js';
import type { CharacterDefinition } from '../../src/battle/composition.js';
import phaseSixFour from '../../src/battle/data/player-phase-six-four.json' with { type: 'json' };
import { danHengPermansorTerraeDefinition } from '../../src/battle/profiles/allies/dan-heng-permansor-terrae.js';
import { ruanMeiDefinition } from '../../src/battle/profiles/allies/ruan-mei.js';
import { resolveCharacter } from '../../src/battle/profiles/player-catalog.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const stats = { hp: white(100000), atk: white(100), def: white(1000), spd: white(100) };
const combatant = (id: string, slot: number, natural = false): EntityDefinition => ({
  id, name: id, profile: id, team: 'ally', slot, level: 80, natural, element: 'physical', stats,
});
const wait = { id: 'wait', name: '等待', category: 'basic' as const, plan: () => [] };

function support(profile: CharacterDefinition, eidolon: number, traces: readonly string[] = [], technique = true) {
  const forms = phaseSixFour.forms as Record<string, {
    skills: { point?: string }[]; traces: Record<string, { requires: number[] }[]>;
  }>;
  const form = forms[`${profile.avatarId}/${profile.form}`]!;
  const points = new Set(form.skills.flatMap(({ point }) => point === undefined ? [] : [point]));
  function enable(point: string) {
    points.add(point);
    for (const requirement of form.traces[point]?.[0]?.requires ?? []) {
      if (!points.has(String(requirement))) enable(String(requirement));
    }
  }
  for (const point of traces) enable(point);
  const result = resolveCharacter({
    key: 'support', avatarId: profile.avatarId, form: 0, level: 80, promotion: 6, eidolon, exRankIds: [],
    traces: [...points].map(pointId => ({ pointId, rawLevel: 1 })), relics: [],
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const data = result.value.player;
  const build = composeBuild(new ProfileRegistry([profile]), { slot: 2, build: data, initialEnergy: data.energyMax! });
  const opening = build.opening({ actor: 'support', kind: 'passive' });
  const enter = technique ? build.opening({ actor: 'support', kind: 'technique' }) : [];
  return { data, build, opening: [...opening, ...enter] };
}

function facts(battle: BattleRuntime) {
  return battle.history().filter(entry => entry.kind === 'event').map(entry => entry.detail as Fact);
}

it.each([ruanMeiDefinition, danHengPermansorTerraeDefinition])('builds $avatarId for every unlocked eidolon with data-resolved levels', profile => {
  for (let eidolon = 0; eidolon <= 6; eidolon++) {
    const { data, build } = support(profile, eidolon, [], false);
    expect(data.eidolon).toBe(eidolon);
    expect(build.profiles[0]?.skills.map(skill => skill.id)).toEqual(['basic', 'skill', 'ultimate']);
    expect(data.skills.ultimate?.level).toBe(eidolon >= 3 ? 3 : 1);
  }
});

it('reassigns the same dragon during legal skill use and stacks the original shield', () => {
  const { build, data, opening } = support(danHengPermansorTerraeDefinition, 0, ['1414101']);
  const { id } = build.entity;
  const primary = combatant('leader', 1);
  const replacement = combatant('second', 3);
  const enemy = { ...combatant('enemy', 1), team: 'enemy' as const };
  const definition: BattleDefinition = {
    id: 'companionship', version: '1', points: 3, pointLimit: 5, opening,
    entities: [primary, { ...build.entity, initialAgRatio: 0 }, replacement, enemy],
    profiles: [...build.profiles, { id: primary.id, skills: [wait] }, { id: replacement.id, skills: [wait] },
      { id: enemy.id, skills: [] }],
  };
  const battle = new BattleRuntime(definition);
  const openingEnd = battle.advance();
  expect(openingEnd.window?.actor, openingEnd.diagnostic).toBe(id);
  const summoned = openingEnd.entities.find(({ definition }) => definition.summonSource === id)!;
  expect(summoned).toMatchObject({ actionAssociation: primary.id, ag: 10000 });
  expect(openingEnd.points).toBe(3);
  const firstShield = openingEnd.modifiers.find(m => m.holder === primary.id && m.hpShield)!;
  const attack = battle.inspect(id).find(({ effective }) => effective.ref.stat === 'atk')!.effective.value;
  expect(firstShield.hpShield).toBeCloseTo(attack * data.skills.skill!.params[0]! + data.skills.skill!.params[1]!);

  battle.submit(openingEnd.window!.id, 'skill');
  const select = battle.advance().window!;
  expect(select.options.map(option => option.id)).toEqual([primary.id, id, replacement.id]);
  battle.submit(select.id, replacement.id);
  const after = battle.advance();
  expect(after.diagnostic).toBeUndefined();
  expect(after.entities.find(entry => entry.definition.id === summoned.definition.id)).toMatchObject({
    actionAssociation: replacement.id, definition: { summoner: id, summonSource: id },
  });
  expect(after.modifiers.find(m => m.id === firstShield.id)?.hpShield).toBeCloseTo(firstShield.hpShield! * 2);
  expect(after.points).toBe(2);
  expect(facts(battle).filter(fact => fact.kind === 'actionAssociationChanged')).toMatchObject([
    { actionAssociation: { current: primary.id } },
    { actionAssociation: { previous: primary.id, current: replacement.id } },
  ]);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(after);
});

it('chooses the least protected ally by the largest independent shield for the dragon bonus', () => {
  const { build, data, opening } = support(danHengPermansorTerraeDefinition, 0, ['1414103']);
  const { id } = build.entity;
  const ally = combatant('leader', 1);
  const enemy = { ...combatant('enemy', 1), team: 'enemy' as const };
  const barrier = (holder: string, source: string, hpShield: number): Step => ({
    kind: 'modifier', modifier: { id: holder + '/' + source, key: 'other', name: 'Other', holder, source, hpShield },
  });
  const definition: BattleDefinition = {
    id: 'dragon-protection', version: '1', points: 3, pointLimit: 5,
    entities: [ally, { ...build.entity, initialAgRatio: 1 }, enemy],
    profiles: [...build.profiles, { id: ally.id, skills: [wait] }, { id: enemy.id, skills: [] }],
    opening: [...opening, barrier(ally.id, ally.id, 1000), barrier(ally.id, id, 900), barrier(id, ally.id, 1500)],
  };
  const battle = new BattleRuntime(definition);
  const result = continuePostActions(battle);
  expect(result.window?.actor, result.diagnostic).toBe(id);
  const own = (holder: string) => result.modifiers.find(m => m.holder === holder && m.key === 'dan-heng-shield')!.hpShield!;
  const attack = battle.inspect(id).find(({ effective }) => effective.ref.stat === 'atk')!.effective.value;
  const params = data.traceParameters['1414103']!;
  expect(own(ally.id) - own(id)).toBeCloseTo(attack * params[1]! + params[2]!);
});

it('applies an automatic free buff, then delays recovery without producing a new break', () => {
  const { build, data, opening } = support(ruanMeiDefinition, 0, ['1303101', '1303102']);
  const { id } = build.entity;
  const partner = { ...combatant('partner', 1, true), initialAgRatio: 0 };
  const enemy = { ...combatant('enemy', 1, true), team: 'enemy' as const,
    toughness: 30, weaknesses: ['physical' as const], initialAgRatio: 0.4 };
  const defeatBreak: Step = { kind: 'attack', attack: { actor: partner.id, label: '试验攻击', category: 'skill',
    element: 'physical', hits: [{ targets: [enemy.id], toughness: 30, flat: 0, crit: false }] } };
  const definition: BattleDefinition = {
    id: 'recovery-imprint', version: '1', points: 3, pointLimit: 5, opening,
    entities: [{ ...build.entity, natural: false }, partner, enemy],
    profiles: [...build.profiles, { id: partner.id, skills: [{ ...wait, id: 'strike', plan: () => [defeatBreak] }] },
      { id: enemy.id, skills: [wait] }],
  };
  const battle = new BattleRuntime(definition);
  const first = battle.advance();
  expect(first.window?.actor, first.diagnostic).toBe(partner.id);
  expect(first.points).toBe(3);
  expect(battle.inspect(partner.id).find(({ effective }) => effective.ref.stat === 'break_efficiency')?.effective.value)
    .toBe(data.skills.skill!.params[1]);
  battle.queueUltimate(id, 'ultimate', first.window!.id);
  const window = continuePostActions(battle).window!;
  expect(window.actor).toBe(partner.id);
  battle.submit(window.id, 'strike');
  const next = continuePostActions(battle);
  expect(next.diagnostic).toBeUndefined();
  const events = facts(battle);
  expect(events.filter(f => f.kind === 'toughnessBroken')).toHaveLength(1);
  expect(events.filter(f => f.kind === 'toughnessRecoveryDelayed')).toMatchObject([{ actor: id, target: enemy.id }]);
  expect(battle.history().filter(entry => entry.kind === 'damage' && entry.label === '附加击破伤害')).toHaveLength(2);
  expect(next.entities.find(({ definition }) => definition.id === enemy.id)?.toughness).toBe(enemy.toughness);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(next);
});
