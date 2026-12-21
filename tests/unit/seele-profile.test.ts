import { expect, it } from 'vitest';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import { cerydraProfile } from '../../src/battle/profiles/allies/cerydra.js';
import { seeleDefinition, seeleProfile } from '../../src/battle/profiles/allies/seele.js';
import { instantiateCharacter } from '../../src/battle/profiles/player-catalog.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

function build(eidolon: number, traces: readonly string[] = []): NormalizedCharacterBuild {
  return { key: 'seele', avatarId: 1102, form: 1, level: 80, promotion: 6, eidolon, exRankIds: [], relics: [],
    traces: [...[1, 2, 3, 4].map(index => ({ pointId: `1110200${index}`, rawLevel: 1 })),
      ...traces.map(pointId => ({ pointId, rawLevel: 1 }))],
  };
}

function resolved(input: NormalizedCharacterBuild): PlayerData {
  const result = resolveSkills(input);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return { ...result.value.player, properties: [], stats: {}, relics: [], relicSets: [] };
}

function enemy(id: string, hp: number, slot: number): EntityDefinition {
  return { id, name: id, profile: 'enemy', team: 'enemy', slot, level: 80, natural: false,
    stats: { hp: { mode: 'total', effective: hp }, def: { mode: 'split', white: 0, convertible: 0, converted: 0 },
      spd: { mode: 'total', effective: 100 } },
  };
}

function synthetic(eidolon: number, enemies: readonly EntityDefinition[], opening: readonly Step[] = [],
  traces: readonly string[] = []) {
  const player = resolved(build(eidolon, traces));
  const profile = seeleProfile(player);
  const definition: BattleDefinition = {
    id: 'seele-test', version: 'test', points: 3, pointLimit: 5, opening, profiles: [profile, { id: 'enemy', skills: [] }],
    entities: [{ id: 'seele', name: '希儿', avatarId: 1102, profile: 'seele', team: 'ally', slot: 1,
      level: 80, energyMax: 120, initialEnergy: 0, initialAgRatio: 0,
      stats: { hp: { mode: 'total', effective: 10000 }, atk: { mode: 'total', effective: 1000 },
        def: { mode: 'split', white: 0, convertible: 0, converted: 0 },
        spd: { mode: 'split', white: 100, convertible: 100, converted: 0 }, crit_rate: { mode: 'total', effective: 0 },
        crit_dmg: { mode: 'total', effective: 1 } },
    }, ...enemies],
  };
  return { definition, profile, player };
}

function facts(battle: BattleRuntime, label: Fact['kind']) {
  return battle.history().filter(event => event.kind === 'event' && event.label === label).map(event => event.detail as Fact);
}

function select(battle: BattleRuntime, skill: string, target: string) {
  const window = continuePostActions(battle).window!;
  expect(window.kind).toBe('skill');
  battle.submit(window.id, skill);
  const targets = battle.advance().window;
  if (targets?.kind === 'target') battle.submit(targets.id, target);
}

it.each([0, 1, 2, 3, 4, 5, 6])('instantiates enhanced E%i with upgraded levels resolved by rank data', eidolon => {
  const outcome = instantiateCharacter(build(eidolon));
  expect(outcome.diagnostics).toEqual([]);
  expect(outcome.ok && outcome.value.entity.avatarId).toBe(1102);
  const data = resolved(build(eidolon));
  expect([data.skills.basic!.level, data.skills.skill!.level, data.skills.ultimate!.level, data.skills.talent!.level]).toEqual([
    eidolon >= 5 ? 2 : 1, eidolon >= 3 ? 3 : 1, eidolon >= 5 ? 3 : 1, eidolon >= 3 ? 3 : 1,
  ]);
});

it('chooses the lowest absolute HP among eligible targets and permits a free automatic kill to trigger Resurgence', () => {
  const fixtures = synthetic(4, [enemy('small', 200, 2), enemy('big', 2500, 1), enemy('other', 450, 3)], [{
    kind: 'attack', attack: { actor: 'seele', label: '触发归刃的攻击', category: 'extra', element: 'quantum',
      hits: [{ targets: ['big', 'small'], flat: 50, crit: false }] },
  }]);
  const definition = { ...fixtures.definition, opening: [
    { kind: 'loseHp' as const, source: 'seele', target: 'big', amount: 2000 },
    { kind: 'loseHp' as const, source: 'seele', target: 'small', amount: 80 },
    ...fixtures.definition.opening,
  ] };
  const battle = new BattleRuntime(definition);
  const window = continuePostActions(battle).window;
  expect(window).toMatchObject({ kind: 'skill', actor: 'seele', context: { actionKind: 'extra' } });
  const firstDeath = facts(battle, 'entityDied')[0]!;
  expect(firstDeath.target).toBe('small');
  expect(firstDeath.context?.skillUse).toMatchObject({ skill: 'skill', automatic: true });
  expect(battle.snapshot().points).toBe(3);
  expect(battle.snapshot().entities.find(e => e.definition.id === 'seele')?.energy).toBe(25);

  select(battle, 'skill', 'other');
  continuePostActions(battle);
  expect(facts(battle, 'entityDied').map(event => event.target)).toEqual(['small', 'other']);
  expect(facts(battle, 'extraTurnStarted')).toHaveLength(1);
  expect(facts(battle, 'extraTurnEnded')).toHaveLength(1);
  expect(battle.snapshot().modifiers.find(modifier => modifier.key === 'seele-speed')?.stacks).toBe(2);
});

it.each([200, 2500])('preserves kill provenance when Cerydra copies the skill against %i HP', hp => {
  const fixtures = synthetic(0, [enemy('front', hp, 1), enemy('back', 80000, 2)]);
  const cerydra = resolved({ ...build(0), key: 'cerydra', avatarId: 1412, form: 0,
    traces: [1, 2, 3, 4].map(index => ({ pointId: `141200${index}`, rawLevel: 1 })) });
  const definition: BattleDefinition = {
    ...fixtures.definition,
    profiles: [...fixtures.definition.profiles, cerydraProfile(cerydra)],
    entities: [...fixtures.definition.entities, { ...fixtures.definition.entities[0]!, id: 'cerydra', profile: 'cerydra',
      name: '刻律德菈', natural: false, slot: 2 }],
    opening: ['military-merit', 'peerage'].map(key => ({ kind: 'modifier', modifier: {
      id: key, key, name: key, holder: 'seele', source: 'cerydra',
    } })),
  };
  const battle = new BattleRuntime(definition);
  select(battle, 'skill', 'front');
  const window = continuePostActions(battle).window;
  expect(window).toMatchObject({ kind: 'skill', actor: 'seele', context: { actionKind: 'extra' } });
  const defeated = facts(battle, 'entityDied')[0]!;
  expect(defeated.target).toBe('front');
  expect(defeated.context?.skillUse?.copied ?? false).toBe(hp === 200);
  expect(battle.snapshot().points).toBe(2);
  select(battle, 'basic', 'back');
  continuePostActions(battle);
  expect(facts(battle, 'extraTurnStarted')).toHaveLength(1);
});

it('reads the E1 target HP for each hit and applies active B2 penetration only during amplification', () => {
  const resistance = { quantum: 0.2 };
  const fixtures = synthetic(1, [{ ...enemy('target', 600, 1), resistances: resistance },
    { ...enemy('survivor', 100000, 2), resistances: resistance }], [], ['11102102']);
  const battle = new BattleRuntime(fixtures.definition);
  select(battle, 'basic', 'target');
  expect(continuePostActions(battle).window?.context.actionKind).toBe('extra');
  const crit = battle.history().filter(event => event.kind === 'decision' && event.label.includes('强袭'));
  expect(crit.map(event => (event.detail as { probability: number }).probability)).toEqual([0, 0.15]);
  const attacks = battle.history().filter(event => event.kind === 'damage' && event.context.skillUse?.skill === 'skill');
  expect(attacks.some(event => (event.detail as DamageTrace).target === 'target')).toBe(true);
  select(battle, 'basic', 'survivor');
  continuePostActions(battle);
  const boosted = battle.history().find(event => event.kind === 'damage' && event.context.actionKind === 'extra')!.detail as DamageTrace;
  expect(boosted.result.resistance.multiplier).toBeCloseTo(1.05);
});

it('snapshots E6 true damage and queues one Resurgence when a marked target dies to Seele', () => {
  const { definition, profile } = synthetic(6, [enemy('marked', 7000, 1), enemy('other', 100000, 2)]);
  const data = profile.skills.find(skill => skill.id === 'ultimate')!;
  const battle = new BattleRuntime({ ...definition, opening: [
    { kind: 'skillUse', use: { actor: 'seele', skill: data.id, category: 'ultimate', target: 'marked',
      execute: view => data.plan(view, 'seele', 'marked') } },
    { kind: 'attack', attack: { actor: 'seele', label: '试探', category: 'extra', element: 'quantum',
      hits: [{ targets: ['marked'], flat: 100, crit: false }] } },
    { kind: 'loseHp', target: 'marked', source: 'seele', amount: 3000, floor: 1 },
  ] });
  const snapshot = continuePostActions(battle);
  const old = battle.history().find(event => event.kind === 'damage' && event.label === '乱蝶')!.detail as DamageTrace;
  const extra = battle.history().find(event => event.kind === 'damage' && event.label === '乱蝶·真实伤害')!.detail as DamageTrace;
  expect(extra.trueDamage).toBe(true);
  expect(extra.result.damage).toBeCloseTo(old.result.damage * 0.3, 0);
  expect(snapshot.diagnostic).toBeUndefined();
  if (!facts(battle, 'entityDied').length) select(battle, 'basic', 'marked');
  expect(continuePostActions(battle).window?.context.actionKind).toBe('extra');
  expect(facts(battle, 'entityDied').find(event => event.target === 'marked')?.holderModifiers).toContainEqual({
    key: 'seele-butterfly', source: 'seele', holder: 'marked',
  });
  select(battle, 'basic', 'other');
  continuePostActions(battle);
  expect(facts(battle, 'extraTurnStarted')).toHaveLength(1);
});

it.each([false, true])('only attributes a teammate’s marked kill to active E6 (%s)', killsSeeleFirst => {
  const { definition, profile } = synthetic(6, [enemy('marked', 15000, 1), enemy('other', 100000, 2)]);
  const skill = profile.skills.find(skill => skill.id === 'ultimate')!;
  const ally: EntityDefinition = {
    ...definition.entities[0]!, id: 'ally', profile: 'ally', name: '友方测试单位', initialAgRatio: 1, slot: 2,
  };
  const allyProfile = { id: 'ally', skills: [{ id: 'pass', name: '等待', category: 'basic' as const, plan: () => [] }] };
  const battle = new BattleRuntime({ ...definition, profiles: [...definition.profiles, allyProfile], entities: [...definition.entities, ally], opening: [
    { kind: 'skillUse', use: { actor: 'seele', skill: skill.id, category: 'ultimate', target: 'marked',
      execute: view => skill.plan(view, 'seele', 'marked') } },
    ...(killsSeeleFirst ? [{ kind: 'fixedDamage' as const, source: 'other', target: 'seele', amount: 10000 }] : []),
    { kind: 'fixedDamage', source: 'ally', target: 'marked', amount: 15000 },
  ] });
  const snapshot = continuePostActions(battle);
  expect(snapshot.diagnostic).toBeUndefined();
  const requests = facts(battle, 'requestEnqueued').filter(event => event.actor === 'seele');
  expect(requests).toHaveLength(killsSeeleFirst ? 0 : 1);
  expect(facts(battle, 'entityDied').find(event => event.target === 'marked')?.actor).toBe('ally');
});

it('applies the opening amplification before one guaranteed critical Technique strike', () => {
  const { definition, player } = synthetic(0, [enemy('target', 100000, 1)]);
  const parts = seeleDefinition.entryParts!({ actor: 'seele', kind: 'technique' }, player)!;
  const battle = new BattleRuntime({ ...definition, opening: parts.flatMap(part => part.steps) });
  const snapshot = battle.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  const hit = battle.history().find(event => event.kind === 'damage' && event.label === '幻身')!.detail as DamageTrace;
  expect(hit.result.critical.multiplier).toBe(2);
  expect(hit.result.damage).toBe(5040);
});

it.each([false, true])('uses the basic attack delay cost only while B3 is active (%s)', active => {
  const { definition } = synthetic(0, [enemy('target', 100000, 1)], [], active ? ['11102103'] : []);
  const battle = new BattleRuntime(definition);
  select(battle, 'basic', 'target');
  const snapshot = continuePostActions(battle);
  expect(snapshot.window?.context.actionKind).toBe('natural');
  expect(snapshot.av).toBe(active ? 80 : 100);
});

it.each([false, true])('activates B1 per real enemy death and caps its stacks (%s)', active => {
  const weak = [1, 2, 3, 4].map(slot => enemy(`weak-${slot}`, 1, slot));
  const { definition } = synthetic(0, [...weak, enemy('survivor', 100000, 5)], weak.map(({ id }) =>
    ({ kind: 'fixedDamage', source: 'seele', target: id, amount: 1, includeOverkill: true })), active ? ['11102101'] : []);
  const battle = new BattleRuntime(definition);
  const snapshot = battle.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  expect(snapshot.modifiers.find(modifier => modifier.key === 'seele-kill-damage')?.stacks).toBe(active ? 3 : undefined);
  select(battle, 'basic', 'survivor');
  continuePostActions(battle);
  const hit = battle.history().find(event => event.kind === 'damage' && event.label === '强袭')!.detail as DamageTrace;
  expect(hit.result.boost.multiplier).toBe(active ? 2.5 : 1);
});

it('clears an unstarted Resurgence at the wave boundary and retargets the automatic skill in the new wave', () => {
  const { definition } = synthetic(0, [enemy('wave-one', 100, 1)]);
  const battle = new BattleRuntime({ ...definition, nextWaves: [{ entities: [enemy('wave-two', 100000, 1)] }] });
  select(battle, 'basic', 'wave-one');
  const snapshot = continuePostActions(battle);
  expect(snapshot.diagnostic).toBeUndefined();
  expect(snapshot.wave).toBe(2);
  expect(facts(battle, 'extraTurnStarted')).toHaveLength(0);
  expect(facts(battle, 'requestCancelled')).toHaveLength(1);
  expect(battle.history().some(event => event.kind === 'damage' && event.context.skillUse?.automatic &&
    (event.detail as DamageTrace).target === 'wave-two')).toBe(true);
});
