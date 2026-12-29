import { expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { instantiateCharacter, resolveCharacter } from '../../src/battle/profiles/player-catalog.js';
import { sundayDefinition } from '../../src/battle/profiles/allies/sunday.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import type { BattleDefinition, EntityDefinition, Fact, Skill, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

function input(eidolon = 0, traces: readonly string[] = []): PlayerData {
  return {
    id: 'support', avatarId: 1313, form: 0, name: '支援者', level: 80, promotion: 6, eidolon,
    element: 'imaginary', energyMax: 130, path: 'Shaman', properties: [], stats: {}, relics: [], relicSets: [],
    traces: traces.map(pointId => ({ pointId, rawLevel: 1 })),
    traceParameters: { 1313101: [40], 1313102: [25], 1313103: [1] },
    ranks: { 131301: [2, 0.16, 0.4], 131302: [0.3, 2], 131304: [8], 131306: [3, 0.02, 1] },
    skills: {
      basic: { id: 131301, params: [1], energy: 20, element: 'imaginary' },
      skill: { id: 131302, params: [1, 0.3, 2, 0.5], energy: 30, cost: 1 },
      ultimate: { id: 131303, params: [0.2, 0.3, 3, 0.12], energy: 5 },
      talent: { id: 131304, params: [0.2, 3] },
      technique: { id: 131307, params: [0.5, 2] },
    },
  };
}

function unit(id: string, initialAgRatio: number): EntityDefinition {
  const stat = (effective: number) => ({ mode: 'total' as const, effective });
  const percent = (convertible: number) => ({ mode: 'split' as const, convertible, converted: 0 });
  return { id, profile: id, name: id, team: 'ally', slot: 1, level: 80, initialAgRatio,
    stats: { hp: stat(500), atk: stat(100), spd: stat(100), crit_dmg: percent(0.5), crit_rate: percent(0.9), all_dmg: percent(0) } };
}

const wait: Skill = { id: 'wait', category: 'basic', name: '等待', plan: () => [] };

function setup(data: PlayerData, units: readonly EntityDefinition[], initialEnergy = 0,
  { technique = false, effects = [], listeners = [] }: {
    technique?: boolean; effects?: readonly Step[]; listeners?: BattleDefinition['fieldListeners'];
  } = {}): BattleDefinition {
  const caster = { ...unit(data.id, 0), energyMax: 130, initialEnergy, path: data.path };
  const enemy = { ...unit('enemy', 1), team: 'enemy' as const, natural: false };
  const opening = [{ actor: data.id, kind: 'entry' as const },
    ...(technique ? [{ actor: data.id, kind: 'technique' as const }] : [])]
    .flatMap(choice => sundayDefinition.entryParts?.(choice, data)?.flatMap(part => part.steps) ?? []);
  return {
    id: 'support-profile-fixture', version: '1', entities: [caster, ...units, enemy],
    points: 1, pointLimit: 5, opening: [...opening, ...effects], fieldListeners: listeners,
    profiles: [...sundayDefinition.profiles(data, undefined), ...units.map(({ id }) => ({
      id, skills: [wait, { id: 'activate', category: 'ultimate' as const, name: '准备',
        legal: (view: import('../../src/battle/types.js').BattleView) =>
          (view.entities.find(unit => unit.definition.id === id)?.counters.progress ?? 0) > 0, plan: () => [] }],
    })), { id: enemy.id, skills: [] }],
  };
}

function useSupportSkill(battle: BattleRuntime, target: string) {
  const choose = battle.advance().window!;
  expect(choose).toMatchObject({ kind: 'skill', actor: 'support' });
  battle.submit(choose.id, 'skill');
  const selection = battle.advance().window!;
  expect(selection).toMatchObject({ kind: 'target', actor: 'support' });
  battle.submit(selection.id, target);
  return continuePostActions(battle);
}

function attribute(battle: BattleRuntime, target: string, key: string): number | undefined {
  return battle.inspect(target).find(({ effective }) => effective.ref.stat === key)?.effective.value;
}

it.each([false, true])('declares skilled party targets and schedules associated actions with Harmony target %s', harmony => {
  const principal = { ...unit('principal', 0.8), path: harmony ? 'Shaman' : 'Warrior' };
  const pet = { ...unit('pet', 0.4), summoner: principal.id };
  const inactivePet = { ...unit('inactive-pet', 1), natural: false, summoner: principal.id };
  const alternate = unit('alternate', 0.2);
  const linkedAction = { ...unit('linked-action', 0.5), summoner: alternate.id, battleEvent: true, selectable: false };
  const data = input(1, ['1313103']);
  const debuffs = [principal, pet].flatMap(({ id }) => ['old', 'new'].map(key => ({
    kind: 'modifier' as const, modifier: { id: id + '/' + key, key, name: key, holder: id, source: 'enemy', values: { debuff: 1 } },
  })));
  const definition = setup(data, [principal, pet, inactivePet, alternate, linkedAction], 0, { effects: [
    ...debuffs,
    { kind: 'associateAction', entity: linkedAction.id, partner: principal.id },
    { kind: 'advanceBatch', targets: [{ entity: principal.id, ratio: -1 }] },
  ] });
  const battle = new BattleRuntime(definition);
  const end = useSupportSkill(battle, principal.id);
  expect(end.diagnostic).toBeUndefined();
  expect(end.window?.actor).toBe(harmony ? alternate.id : principal.id);
  expect(end.av).toBe(harmony ? 20 : 0);
  expect(end.points).toBe(0);
  expect(end.modifiers.some(modifier => modifier.id === principal.id + '/new' || modifier.id === pet.id + '/new')).toBe(false);
  expect(end.modifiers.filter(modifier => modifier.key === 'old')).toHaveLength(2);
  expect(attribute(battle, principal.id, 'all_dmg')).toBeCloseTo(0.8);
  expect(attribute(battle, inactivePet.id, 'all_dmg')).toBeCloseTo(0.8);
  expect(end.modifiers.find(modifier => modifier.holder === principal.id && modifier.key === 'sunday/defense-ignore')
    ?.values?.ignore).toBe(0.16);
  expect(end.modifiers.find(modifier => modifier.holder === linkedAction.id && modifier.key === 'sunday/defense-ignore')
    ?.values?.ignore).toBe(0.4);

  const facts = battle.history().filter(entry => entry.kind === 'event').map(entry => entry.detail as Fact);
  expect(facts.find(fact => fact.kind === 'skillTargetsResolved')).toMatchObject({ skillTargeting: {
    ability: '131302', primary: [principal.id], secondary: [pet.id, inactivePet.id],
  } });
  const adjusted = facts.filter(fact => fact.kind === 'timelineAdjusted' && fact.context?.skillUse?.skill === 'skill');
  expect(adjusted.map(({ target }) => target)).toEqual(harmony ? [] : [principal.id, pet.id, linkedAction.id]);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(end);
});

it.each([false, true])('keeps tagged recovery and the target event in one protected action with minimum energy trace %s', traceEnabled => {
  const principal = unit('principal', 0.7);
  const data = input(6, traceEnabled ? ['1313101'] : []);
  const increment = { kind: 'counter', entity: principal.id, key: 'progress', amount: 1 } as const;
  const definition = setup(data, [principal], 130, { technique: true, listeners: [
    { kind: 'skillTargetsResolved', run: event => event.skillTargeting?.ability === '131303' ? [increment] : [] },
    { kind: 'energyRecovery', run: event => event.gain?.recovery?.tag === 'skillRecovery' ? [increment] : [] },
  ] });
  const battle = new BattleRuntime(definition);
  battle.queueUltimate(data.id, 'ultimate', battle.advance().window!.id);
  const target = battle.advance().window!;
  expect(target).toMatchObject({ kind: 'target', actor: data.id });
  battle.submit(target.id, principal.id);
  let state = battle.snapshot();
  let between = false;
  while (state.status === 'running') {
    state = battle.step();
    if (state.entities.find(unit => unit.definition.id === principal.id)?.counters.progress !== 1) continue;
    between = true;
    expect(battle.ultimateOptions()).toEqual([]);
  }
  expect(state.diagnostic).toBeUndefined();
  expect(between).toBe(true);
  expect(state.entities.find(unit => unit.definition.id === principal.id)).toMatchObject({ energy: 0, counters: { progress: 2 } });
  expect(state.points).toBe(3);
  const recovery = battle.history().find(entry => entry.label === 'energyRecovery')!.detail;
  expect(recovery).toMatchObject({ target: principal.id, gain: {
    origin: 'skill', source: data.id, requested: traceEnabled ? 40 : 0, recovery: { tag: 'skillRecovery' },
  }, energyRecovery: { actual: 0 } });
  expect(attribute(battle, principal.id, 'crit_dmg')).toBeCloseTo(0.97);
  expect(attribute(battle, principal.id, 'all_dmg')).toBeCloseTo(0.8);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(state);
});

it.each([0, 4])('gates opening and turn energy by enabled traces and rank %s', eidolon => {
  const data = input(eidolon, ['1313102']);
  const battle = new BattleRuntime(setup(data, [unit('principal', 0.7)]));
  const start = battle.advance();
  expect(start.entities.find(unit => unit.definition.id === data.id)?.energy).toBe(eidolon === 4 ? 33 : 25);
});

it('refunds points only for the linked target and limits overflow conversion to three talent stacks', () => {
  const principal = { ...unit('principal', 0.7), natural: false };
  const alternate = { ...unit('alternate', 0.8), natural: false };
  const data = input(6);
  const definition = setup(data, [principal, alternate], 130);
  const battle = new BattleRuntime(definition);
  battle.queueUltimate(data.id, 'ultimate', battle.advance().window!.id);
  battle.submit(battle.advance().window!.id, principal.id);
  continuePostActions(battle);
  expect(battle.snapshot().points).toBe(3);

  for (const [target, points] of [[principal.id, 3], [alternate.id, 2], [principal.id, 2], [principal.id, 1]] as const) {
    const state = useSupportSkill(battle, target);
    expect(state.diagnostic).toBeUndefined();
    expect(state.points).toBe(points);
  }
  expect(battle.snapshot().modifiers.find(modifier => modifier.holder === principal.id && modifier.key === 'sunday/critical-rate')
    ?.stacks).toBe(3);
  expect(attribute(battle, principal.id, 'crit_dmg')).toBeCloseTo(1.5);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(battle.snapshot());
});

it.each([0, 1, 2, 3, 4, 5, 6])('assembles the formal character build at E%s', eidolon => {
  const build: NormalizedCharacterBuild = {
    key: 'sunday', avatarId: 1313, form: 0, level: eidolon === 0 ? 1 : 80, promotion: eidolon === 0 ? 0 : 6,
    eidolon, traces: [1, 2, 3, 4, 7].map(number => ({ pointId: '131300' + number, rawLevel: 1 })),
    relics: [], exRankIds: [],
  };
  const result = instantiateCharacter(build);
  expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
  if (result.ok) expect(result.value.profiles[0]?.skills.map(move => move.id)).toEqual(['basic', 'skill', 'ultimate']);
  const resolved = resolveCharacter(build);
  if (!resolved.ok) throw new Error(JSON.stringify(resolved.diagnostics));
  expect(Object.fromEntries(['basic', 'skill', 'ultimate', 'talent'].map(key =>
    [key, resolved.value.player.skills[key]?.level]))).toEqual({
    basic: eidolon >= 3 ? 2 : 1, ultimate: eidolon >= 3 ? 3 : 1,
    skill: eidolon >= 5 ? 3 : 1, talent: eidolon >= 5 ? 3 : 1,
  });
});
