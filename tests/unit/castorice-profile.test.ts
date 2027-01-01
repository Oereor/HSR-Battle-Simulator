import { describe, expect, it } from 'vitest';
import remembrance from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { castoriceEntry, castoriceProfiles, castoriceTechnique } from '../../src/battle/profiles/allies/castorice.js';
import { cyreneProfiles } from '../../src/battle/profiles/allies/cyrene.js';
import { hyacineProfiles } from '../../src/battle/profiles/allies/hyacine.js';
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData, ServantData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { projectSimulationPoints } from '../../src/battle/verification.js';
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';

const data = remembrance.players[0] as PlayerData;
const servant = remembrance.servants.castorice as ServantData;
const dragon = 'netherwing:1';
const owner: EntityDefinition = {
  id: data.id, profile: data.id, name: data.name, team: 'ally', slot: 1, level: data.level,
  stats: {
    all_dmg: { mode: 'split', convertible: 0, converted: 0 },
    ...createStatSeedFromPropertyContributions(data.id, data.properties).stats,
  },
};

function enemy(id = 'target', hp = 1_000_000): EntityDefinition {
  return { id, profile: 'enemy', name: id, team: 'enemy', slot: 1, level: 95, natural: false,
    stats: {
      hp: { mode: 'total', effective: hp }, def: { mode: 'split', white: 500, convertible: 500, converted: 0 },
      spd: { mode: 'total', effective: 100 },
    },
  };
}

function scenario(opening: readonly Step[], initial = enemy()): BattleDefinition {
  return {
    id: 'castorice-unit', version: '1', entities: [owner, initial], opening, points: 3, pointLimit: 5,
    profiles: [...castoriceProfiles(data, servant), { id: 'enemy', skills: [] }],
  };
}

function techniqueOpening(): Step[] {
  return [...castoriceTechnique(data), ...castoriceEntry(data, servant, true)];
}

function rankScenario(eidolon: number, opening: readonly Step[] = [], initial = enemy()) {
  const resolution = resolveSkills({ avatarId: 1407, form: 0, key: data.id, level: data.level, promotion: data.promotion,
    eidolon, traces: data.traces, exRankIds: [], relics: [] });
  if (!resolution.ok) throw new Error(JSON.stringify(resolution.diagnostics));
  const build = { ...data, ...resolution.value.player };
  const spirit = resolution.value.servant!;
  const profiles = castoriceProfiles(build, spirit);
  const baseline = scenario([], initial);
  const castorice = { ...owner, stats: { ...owner.stats, heal_taken: { mode: 'split' as const, convertible: 0, converted: 0 } } };
  const fixture: BattleDefinition = {
    ...baseline, profiles: [...profiles, { id: 'enemy', skills: [] }], entities: [castorice, initial],
    opening: [...castoriceTechnique(build), ...castoriceEntry(build, spirit, true), ...opening],
  };
  return { fixture, levels: resolution.value.levels, build, spirit };
}

function state(battle: BattleRuntime, id: string) {
  const result = battle.snapshot().entities.find(entry => entry.definition.id === id);
  if (!result) throw new Error(`Missing test entity ${id}`);
  return result;
}

function select(battle: BattleRuntime, id: string, actor = dragon) {
  const { window, status, diagnostic } = battle.advance();
  expect(status, diagnostic).toBe('waiting');
  expect(window).toMatchObject({ actor, options: expect.arrayContaining([expect.objectContaining({ id })]) });
  if (!window) throw new Error('Missing Castorice test input');
  battle.submit(window.id, id);
  return window;
}

it('identifies the E1 joint skill by ID independently of its display label', () => {
  const { build } = rankScenario(1);
  const strike = (skillId: number, label: string): Step => ({ kind: 'attack', attack: {
    actor: owner.id, category: 'skill', skillId, label, element: 'quantum', hits: [{ targets: ['target'], flat: 50 }],
  } });
  const { fixture } = rankScenario(1, [
    { kind: 'adjustHp', source: owner.id, target: 'target', amount: -500_000 },
    strike(build.skills.skill!.id, build.skills.enhancedSkill!.name!),
    strike(build.skills.enhancedSkill!.id, 'translated label'),
  ]);
  const battle = new BattleRuntime(fixture);
  expect(battle.advance().diagnostic).toBeUndefined();
  expect(battle.history().filter(entry => entry.kind === 'damage')
    .map(entry => (entry.detail as DamageTrace).result.original.multiplier)).toEqual([1, 1.4]);
});

it.each(['1407101', '1407102', '1407103'])('disables only Castorice trace %s at level zero', point => {
  const build = { ...data, traces: data.traces.map(row => row.pointId === point ? { ...row, rawLevel: 0 } : row) };
  const profiles = [...castoriceProfiles(build, servant), { id: 'enemy', skills: [] }];
  const opening = new BattleRuntime({ ...scenario([...castoriceEntry(build, servant, false),
    { kind: 'heal', target: data.id, source: data.id, amount: 200 }]), profiles });
  const start = opening.advance();
  expect(start.diagnostic).toBeUndefined();
  expect(state(opening, data.id).counters.newbud).toBe(point === '1407101' ? 10_200 : 10_400);
  expect(start.modifiers.some(entry => entry.key === 'castorice-torch-speed')).toBe(point !== '1407102');
  const battle = new BattleRuntime({ ...scenario([...castoriceTechnique(build), ...castoriceEntry(build, servant, true)]), profiles });
  select(battle, 'skill');
  const breath = battle.advance();
  expect(breath.diagnostic).toBeUndefined();
  expect(breath.modifiers.some(entry => entry.key === 'netherwing-breath-damage')).toBe(point !== '1407103');
});

it.each([0, 1, 6])('E%i uses the current target HP thresholds for the dragon claw', eidolon => {
  const { fixture } = rankScenario(eidolon, [
    { kind: 'adjustHp', source: owner.id, target: 'target', amount: -200_000 },
    { kind: 'adjustHp', source: owner.id, target: 'low', amount: -500_000 },
  ]);
  const low = { ...enemy('low'), slot: 2 };
  const full = { ...enemy('full'), slot: 3 };
  const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, low, full] });
  if (eidolon >= 2) select(battle, 'enhancedSkill', owner.id);
  select(battle, 'basic');
  expect(battle.advance().diagnostic).toBeUndefined();
  const hits = battle.history().filter(entry => entry.kind === 'damage' && entry.label === servant.skills['1140701']!.name)
    .map(entry => entry.detail as DamageTrace);
  expect(hits.map(hit => [hit.target, hit.result.original.multiplier])).toEqual([
    ['target', eidolon >= 1 ? 1.2 : 1], [low.id, eidolon >= 1 ? 1.4 : 1], [full.id, 1],
  ]);
});

it.each([2, 6])('E%i advances Castorice before the dragon and spends two free breaths independently from Newbud', eidolon => {
  const { fixture } = rankScenario(eidolon);
  const battle = new BattleRuntime(fixture);
  select(battle, 'enhancedSkill', owner.id);
  select(battle, 'skill');
  const first = battle.advance();
  expect(first.window?.options.map(option => option.id)).toContain('continue');
  expect(state(battle, owner.id).counters.newbud).toBe(10200);
  const healthy = state(battle, dragon).hp;
  expect(state(battle, dragon).counters['netherwing-temper']).toBe(1);
  select(battle, 'continue');
  expect(battle.advance().window?.options.map(option => option.id)).toContain('continue');
  expect(state(battle, dragon).hp).toBe(healthy);
  expect(state(battle, dragon).counters['netherwing-temper']).toBe(0);
  select(battle, 'continue');
  expect(battle.advance().diagnostic).toBeUndefined();
  expect(state(battle, dragon).hp).toBe(healthy - 0.25 * state(battle, dragon).maxHp);
});

it.each([3, 4, 6])('E%i includes its receiving bonus in nominal healing of newly spawned allies', eidolon => {
  const recipient = { ...owner, id: 'recipient', profile: 'enemy', slot: 2, natural: false,
    stats: { ...owner.stats, heal_taken: { mode: 'split' as const, convertible: 0, converted: 0 } } };
  const { fixture } = rankScenario(eidolon, [
    { kind: 'spawn', entity: recipient },
    { kind: 'heal', source: owner.id, target: recipient.id, scaling: 'base', amount: 1000 },
  ]);
  const battle = new BattleRuntime(fixture);
  expect(battle.advance().diagnostic).toBeUndefined();
  const heal = battle.history().find(entry => entry.kind === 'event' && entry.label === 'healed' &&
    (entry.detail as Fact).target === recipient.id)?.detail as Fact;
  expect(heal.nominalAmount).toBeCloseTo(1000 * (1 + (data.stats.heal_rate ?? 0) + (eidolon >= 4 ? 0.2 : 0)));
  expect(heal.amount).toBe(0);
});

it.each([5, 6])('E%i gates Quantum penetration and weakness-independent dragon toughness damage', eidolon => {
  const target = { ...enemy(), toughness: 400, weaknesses: ['fire'] as const };
  const { fixture } = rankScenario(eidolon, [], target);
  const battle = new BattleRuntime(fixture);
  select(battle, 'enhancedSkill', owner.id);
  select(battle, 'basic');
  expect(battle.advance().diagnostic).toBeUndefined();
  const hits = battle.history().filter(entry => entry.kind === 'damage').map(entry => entry.detail as DamageTrace);
  expect(hits).toHaveLength(3);
  expect(hits.map(hit => hit.result.resistance.penetration)).toEqual(Array.from({ length: 3 }, () => eidolon >= 6 ? 0.2 : 0));
  expect(hits.map(hit => hit.toughness.ratio)).toEqual(eidolon >= 6 ? [0, 1, 1] : [0, 0, 0]);
});

it.each([[2, false], [3, false], [5, true], [6, true], [6, false]] as const)(
  'E%i uses its effective explosion Skill ID with active route %s', (eidolon, active) => {
    const target = { ...enemy(), toughness: 600, weaknesses: ['fire'] as const };
    const { fixture, levels, spirit } = rankScenario(eidolon, active ? [
      { kind: 'counter', entity: dragon, key: 'netherwing-temper', amount: 0, set: true },
      { kind: 'compute', run: view => [{
        kind: 'adjustHp', target: dragon, source: owner.id,
        amount: 1 - view.entities.find(entry => entry.definition.id === dragon)!.hp,
      }] },
    ] : [{ kind: 'fixedDamage', target: dragon, source: target.id, amount: 1e6 }], target);
    for (const [id, threshold, delta] of [[140701, 3, 1], [140703, 3, 2], [1140703, 3, 1], [1140705, 3, 1],
      [1140706, 3, 1], [1140712, 3, 1], [140702, 5, 2], [140704, 5, 2], [140709, 5, 2],
      [1140701, 5, 1], [1140702, 5, 1]] as const) {
      expect(levels.find(row => row.skillId === id)).toMatchObject({ delta: eidolon >= threshold ? delta : 0 });
    }
    const battle = new BattleRuntime(fixture, { mode: 'seeded', seed: 1 });
    if (active) {
      select(battle, 'enhancedSkill', owner.id);
      select(battle, 'skill');
    }
    expect(battle.advance().diagnostic).toBeUndefined();
    const row = spirit.skills[active ? '1140712' : '1140706']!;
    const hits = battle.history().filter(entry => entry.kind === 'damage' && entry.label === row.name)
      .map(entry => entry.detail as DamageTrace);
    expect(hits).toHaveLength(eidolon >= 6 ? 9 : 6);
    expect(new Set(hits.map(hit => hit.attack)).size).toBe(1);
    expect(state(battle, dragon).departed).toBe(true);
    for (const hit of hits) {
      const hp = hit.reads.find(read => read.ref.entity === owner.id && read.ref.stat === 'hp')!.value;
      expect(hit.result.base.damage).toBeCloseTo(hp * row.params[0]!);
      expect(hit.result.resistance.penetration).toBe(eidolon >= 6 ? 0.2 : 0);
      expect(hit.toughness.ratio).toBe(eidolon >= 6 ? 1 : 0);
    }
  },
);

describe('遐蝶与死龙', () => {
  it('同一次群攻由死龙接受全部致死溢出，攻击结束后只引爆与群疗一次', () => {
    const ally: EntityDefinition = { ...owner, id: 'second', profile: 'second', slot: 2, natural: false };
    const fixture = scenario([
      ...techniqueOpening(),
      { kind: 'attack', attack: { actor: 'target', category: 'skill', label: 'fatal blast', element: 'physical',
        trueDamage: true, hits: [{ targets: [owner.id, ally.id], flat: 100_000, crit: false }] } },
    ]);
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, ally],
      profiles: [...fixture.profiles, { id: ally.profile, skills: [] }] });
    const snapshot = battle.advance();
    expect(snapshot.diagnostic).toBeUndefined();
    const facts = battle.history().filter(event => event.kind === 'event').map(event => event.detail as Fact);
    const transfers = facts.filter(fact => fact.hp?.kind === 'damageTransfer');
    expect(transfers).toHaveLength(2);
    expect(transfers[0]).toMatchObject({ target: dragon, hp: { after: 0 } });
    expect(transfers[1]).toMatchObject({ target: dragon, hp: { before: 0, after: 0 } });
    for (const [index, holder] of [owner.id, ally.id].entries()) {
      const loss = facts.find(fact => fact.target === holder && fact.actor === 'target' && fact.kind === 'hpChanged')!;
      expect(loss.hp?.after).toBe(1);
      expect(transfers[index]?.hp?.requested).toBe(-(100_000 - loss.hp!.before + 1) * 5);
      expect(facts.filter(fact => fact.kind === 'healed' && fact.actor === dragon && fact.target === holder)).toHaveLength(1);
      expect(state(battle, holder).hp).toBeGreaterThan(1);
    }
    expect(facts.filter(fact => fact.kind === 'entityDied' && fact.target === dragon)).toHaveLength(1);
    expect(facts.findIndex(fact => fact.kind === 'entityDied' && fact.target === dragon))
      .toBeGreaterThan(facts.findIndex(fact => fact === transfers[1]));
    expect(snapshot.modifiers.some(modifier => modifier.key === 'netherwing-protection')).toBe(false);
  });

  it('在秘技进战时先召唤死龙，再以实际生命消耗恢复死龙', () => {
    const battle = new BattleRuntime(scenario(techniqueOpening()));
    const result = battle.advance();
    expect(result.status, result.diagnostic).toBe('waiting');
    const castorice = state(battle, data.id);
    const netherwing = state(battle, dragon);
    expect(result.window).toMatchObject({ actor: dragon, origin: 'naturalSkill' });
    expect(result.av).toBe(0);
    expect(castorice.hp).toBeCloseTo(castorice.maxHp * 0.6, 9);
    expect(netherwing.maxHp).toBe(34_000);
    expect(netherwing.hp).toBeCloseTo(17_000 + castorice.maxHp * 0.4, 9);
    expect(battle.history().filter(({ kind, label, detail }) => kind === 'event' && label === 'timelineAdjusted' &&
      (detail as Fact).target === dragon).map(({ detail }) => detail as Fact).map(({ amount }) => amount)).toEqual([-10_000]);
    expect(result.modifiers).toContainEqual(expect.objectContaining({
      holder: 'target', key: 'netherworld-resistance', damageTaken: { resistanceReduction: 0.2 },
    }));
    expect(result.modifiers.filter(({ key }) => key === 'castorice-torch-speed').map(({ holder }) => holder))
      .toEqual([data.id]);
    expect(battle.history().filter(({ label }) => label === 'healed')).toHaveLength(0);
  });

  it('按遐蝶自身生命变化移除并重新应用倒置的火炬', () => {
    const battle = new BattleRuntime(scenario([
      ...castoriceEntry(data, servant, false),
      { kind: 'loseHp', target: data.id, source: data.id, amount: 12_000, floor: 1 },
      { kind: 'heal', target: data.id, source: data.id, amount: 12_000 },
    ]));
    const { modifiers, av } = battle.advance();
    expect(modifiers.filter(({ key }) => key === 'castorice-torch-speed')).toHaveLength(1);
    expect(battle.history().some(({ kind, label, detail }) => kind === 'event' && label === 'modifierRemoved' &&
      (detail as { reason?: string }).reason === '生命值低于行迹条件')).toBe(true);
    expect(av).toBeCloseTo(10_000 / (95 * (1 - 0.08 + 0.4)));
  });

  it('战技消耗生命，在没有战技点时仍可施放', () => {
    const opening = castoriceEntry(data, servant, false);
    const battle = new BattleRuntime({ ...scenario(opening), points: 0 });
    select(battle, 'skill', data.id);
    select(battle, 'target', data.id);
    expect(battle.advance().points).toBe(0);
    expect(state(battle, data.id).hp).toBeCloseTo(state(battle, data.id).maxHp * 0.7, 9);
  });

  it('在未召唤死龙时记录开场新蕊、实际扣血和各受疗目标的折算上限', () => {
    const ally = { ...owner, id: 'ally', profile: 'ally', slot: 2, natural: false };
    const fixture = scenario([
      ...castoriceEntry(data, servant, false),
      { kind: 'loseHp', target: data.id, source: data.id, amount: 7_000, floor: 1 },
      { kind: 'heal', target: data.id, source: data.id, amount: 6_000 },
      { kind: 'heal', target: data.id, source: data.id, amount: 200 },
      { kind: 'heal', target: ally.id, source: data.id, amount: 6_000 },
    ]);
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, ally],
      profiles: [...fixture.profiles, { id: ally.profile, skills: [] }] });
    const result = battle.advance();
    expect(result.status, result.diagnostic).toBe('waiting');
    expect(state(battle, data.id).counters.newbud).toBe(10_200 + 7_000 + 4_080 + 4_080);
    expect(battle.history().filter(({ kind, label }) => kind === 'event' && label === 'resourceChanged')
      .map(({ detail }) => (detail as Fact).amount)).toEqual([10_200, 7_000, 4_080, 4_080]);
  });

  it('雨过天晴对满血队友的溢出治疗计入小伊卡和新蕊的账本', () => {
    const hyacine = remembrance.players[2] as PlayerData;
    const ica = remembrance.servants.hyacine as ServantData;
    const healer = { ...owner, id: hyacine.id, profile: hyacine.id, slot: 2, natural: false };
    const spirit = { ...healer, id: 'ica:1', profile: ica.id, summoner: healer.id, slot: 3,
      stats: { ...healer.stats, heal_rate: { mode: 'split' as const, convertible: 0, converted: 0 } } };
    const fixture = scenario([
      ...castoriceEntry(data, servant, false),
      { kind: 'spawn', entity: spirit },
      { kind: 'modifier', modifier: { id: 'test-rain', key: 'after-rain', name: '雨过天晴',
        source: healer.id, holder: healer.id, stacks: 2 } },
      { kind: 'loseHp', source: healer.id, target: healer.id, amount: 10 },
    ]);
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, healer],
      profiles: [...fixture.profiles, ...hyacineProfiles(hyacine, ica)] });
    const snapshot = battle.advance();
    expect(snapshot.status, snapshot.diagnostic).toBe('waiting');
    const heals = battle.history().filter(({ kind, label }) => kind === 'event' && label === 'healed')
      .map(({ detail }) => detail as Fact);
    expect(heals.map(({ target }) => target)).toEqual([healer.id, owner.id, healer.id, spirit.id]);
    const fullHpHeal = heals.find(({ target }) => target === owner.id)!;
    expect(fullHpHeal).toMatchObject({ actor: spirit.id, amount: 0, hp: { overflow: fullHpHeal.nominalAmount } });
    expect(fullHpHeal.nominalAmount).toBeGreaterThan(0);
    expect(state(battle, spirit.id).counters['ica-healing'])
      .toBeCloseTo(heals.reduce((total, { nominalAmount }) => total + nominalAmount!, 0));
    expect(state(battle, owner.id).counters.newbud)
      .toBeCloseTo(10_200 + 10 + state(battle, spirit.id).maxHp * 0.04 + state(battle, spirit.id).counters['ica-healing']!);
  });

  it('德谬歌的单向生命同步与风堇星魂直接治疗分别补充新蕊', () => {
    const hyacine = remembrance.players[2] as PlayerData;
    const cyrene = remembrance.players[3] as PlayerData;
    const healer = { ...owner, id: hyacine.id, profile: hyacine.id, slot: 2, natural: false };
    const summoner = { ...owner, id: cyrene.id, profile: cyrene.id, slot: 3, natural: false };
    const spirit = { ...summoner, id: 'demiurge:1', profile: 'demiurge', summoner: summoner.id, slot: 4, selectable: false };
    const fixture = scenario([
      ...castoriceEntry(data, servant, false),
      { kind: 'modifier', modifier: { id: 'test-rain', key: 'after-rain', name: '雨过天晴',
        source: healer.id, holder: healer.id, stacks: 2 } },
      { kind: 'loseHp', source: summoner.id, target: summoner.id, amount: 200 },
      { kind: 'attack', attack: { actor: spirit.id, label: '德谬歌测试攻击', category: 'basic',
        element: 'ice', hits: [{ targets: ['target'], flat: 100, crit: false }] } },
    ]);
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, healer, summoner, spirit],
      profiles: [...fixture.profiles, ...hyacineProfiles(hyacine, remembrance.servants.hyacine as ServantData),
        ...cyreneProfiles(cyrene, remembrance.servants.cyrene as ServantData)] });
    const snapshot = battle.advance();
    expect(snapshot.status, snapshot.diagnostic).toBe('waiting');
    const facts = battle.history().filter(({ kind }) => kind === 'event').map(({ detail }) => detail as Fact);
    const synchronized = facts.find(({ target, hp }) => target === spirit.id && hp?.kind === 'synchronization');
    expect(synchronized?.amount).toBeCloseTo(-200);
    const restored = facts.find(({ kind, actor, target }) => kind === 'healed' && actor === healer.id && target === spirit.id);
    expect(restored?.amount).toBeCloseTo(200);
    expect(restored?.nominalAmount).toBeGreaterThan(200);
    expect(state(battle, spirit.id).hp).toBeCloseTo(state(battle, spirit.id).maxHp);
    expect(state(battle, summoner.id).hp).toBeCloseTo(state(battle, summoner.id).maxHp - 200);
    expect(state(battle, owner.id).counters.newbud).toBeCloseTo(10_200 + 400 + restored!.nominalAmount!);
  });

  it('风堇光锥只消耗可选中的队友和忆灵的生命', () => {
    const hyacine = remembrance.players[2] as PlayerData;
    const healer = { ...owner, id: hyacine.id, profile: hyacine.id, slot: 2, natural: false };
    const demiurge = { ...healer, id: 'demiurge:1', profile: 'demiurge', slot: 3, selectable: false, summoner: owner.id };
    const fixture = scenario([
      ...techniqueOpening(),
      { kind: 'skillUse', use: { actor: healer.id, skill: 'skill', category: 'skill', execute: () => [] } },
    ]);
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, healer, demiurge], profiles: [
      ...fixture.profiles, { id: healer.profile, skills: [], behaviors: composeEquipment(hyacine) },
      { id: demiurge.profile, skills: [] },
    ] });
    const result = battle.advance();
    expect(result.window?.actor).toBe(dragon);
    const changes = battle.history().filter(({ label }) => label === 'hpChanged')
      .map(({ detail }) => detail as Fact).filter(({ actor, hp }) => actor === healer.id && hp?.kind === 'cost');
    expect(changes.map(({ target }) => target)).toEqual(expect.arrayContaining([owner.id, healer.id, dragon]));
    expect(changes).toHaveLength(3);
    expect(state(battle, demiurge.id).hp).toBe(state(battle, demiurge.id).maxHp);
    expect(state(battle, healer.id).counters['cone-hp']).toBeCloseTo(changes.reduce((sum, { amount }) => sum - amount!, 0));
  });

  it('接受直接终结技补满新蕊，死龙在场时不把该补充转为生命', () => {
    const battle = new BattleRuntime(scenario([...techniqueOpening(), { kind: 'activateUltimates', source: 'support' }]));
    const result = battle.advance();
    expect(result.status, result.diagnostic).toBe('waiting');
    expect(state(battle, data.id).counters.newbud).toBe(34_000);
    expect(state(battle, dragon).hp).toBeCloseTo(17_000 + state(battle, data.id).maxHp * 0.4, 9);
    expect(result.window?.options.map(({ id }) => id)).not.toContain('ultimate');
  });

  it('再次召唤死龙时刷新队友的怒啸增伤', () => {
    const battle = new BattleRuntime(scenario([...techniqueOpening(),
      { kind: 'depart', entity: dragon, reason: 'test' }, { kind: 'activateUltimates', source: 'support' },
    ]));
    const opening = battle.advance();
    battle.queueUltimate(data.id, 'ultimate', opening.window?.id);
    const afterSummon = battle.advance();
    expect(afterSummon.entities.find(({ definition }) => definition.id === 'netherwing:2')?.hp).toBeGreaterThan(0);
    const warCries = afterSummon.modifiers.filter(({ key, holder }) => key === 'netherwing-war-cry' && holder === data.id);
    expect(warCries).toHaveLength(1);
    expect(warCries[0]?.lifetime?.turns).toBe(3);
  });

  it('已提交的生死之诗缺少载荷时报告具体字段', () => {
    const battle = new BattleRuntime(scenario([
      { kind: 'modifier', modifier: { id: 'invalid', key: 'cyrene/castorice-poem', name: '生死',
        source: data.id, holder: data.id, values: { capRatio: 2 } } },
      ...castoriceEntry(data, servant, false),
    ]));
    const state = battle.advance();
    expect(state.status).toBe('blocked');
    expect(state.diagnostic).toContain('cyrene/castorice-poem/multiplierPerPercent');
  });

  it('将昔涟诗篇许可的溢出新蕊按召唤时敌人数转入新一代死龙', () => {
    const battle = new BattleRuntime(scenario([
      ...castoriceEntry(data, servant, false),
      { kind: 'modifier', modifier: { id: 'poem', key: 'cyrene/castorice-poem', name: '献予「生死」之诗',
        source: data.id, holder: data.id, values: {
          capRatio: 2, multiplierPerPercent: 0.0024, sparseMultiplierPerPercent: 0.0048, sparseThreshold: 2,
        } } },
      { kind: 'activateUltimates', source: 'support' },
      { kind: 'loseHp', target: data.id, source: data.id, amount: 5_000 },
    ]));
    const opening = battle.advance();
    expect(opening.status, opening.diagnostic).toBe('waiting');
    expect(state(battle, data.id).counters['newbud-overflow']).toBe(5_000);
    battle.queueUltimate(data.id, 'ultimate', opening.window?.id);
    const afterUltimate = battle.advance();
    expect(afterUltimate.status, afterUltimate.diagnostic).toBe('waiting');
    expect(state(battle, data.id).counters['newbud-overflow']).toBe(0);
    expect(state(battle, dragon).counters['netherwing-explosion-bonus']).toBeCloseTo(14 * (0.0024 + 0.0048), 10);
  });

  it('保持每阶段逐段结算，并在整次攻击结束时发布一次攻击完成', () => {
    const hyacine = remembrance.players[2] as PlayerData;
    const healer = { ...owner, id: hyacine.id, profile: hyacine.id, slot: 2, natural: false };
    const fixture = scenario([...techniqueOpening(), { kind: 'modifier', modifier: {
      id: 'test-rain', key: 'after-rain', name: '雨过天晴', source: healer.id, holder: healer.id, stacks: 2,
    } }]);
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, healer],
      profiles: [...fixture.profiles, ...hyacineProfiles(hyacine, remembrance.servants.hyacine as ServantData)] }, { seed: 1 });
    battle.advance();
    const initialHp = state(battle, dragon).hp;
    select(battle, 'skill');
    const continuation = battle.advance();
    expect(continuation.status, continuation.diagnostic).toBe('waiting');
    expect(battle.history().some(({ label }) => label === 'attackEnded')).toBe(false);
    expect(state(battle, dragon).hp).toBeCloseTo(initialHp - 8_500, 9);
    const first = select(battle, 'continue');
    const second = select(battle, 'continue');
    expect(first.context.turn).toBe(second.context.turn);
    battle.advance();
    expect(state(battle, dragon)).toMatchObject({ hp: 0, departed: true });
    const events = battle.history();
    const attacks = (label: string) => {
      const hits = events.filter(event => event.kind === 'damage' && event.label === label)
        .map(({ detail }) => detail as DamageTrace);
      const groups = new Map<string, number>();
      for (const hit of hits) groups.set(hit.attack, (groups.get(hit.attack) ?? 0) + 1);
      return [...groups];
    };
    const breaths = attacks('燎尽黯泽的焰息');
    expect(breaths.map(([, count]) => count)).toEqual([30]);
    expect(attacks('灼掠幽墟的晦翼')).toEqual([[breaths[0]![0], 6]]);
    expect(events.filter(({ kind, label }) => kind === 'event' && label === 'attackEnded')).toHaveLength(1);
    const heal = events.find(({ kind, label, detail }) => kind === 'event' && label === 'healed' &&
      (detail as Fact).actor === healer.id && (detail as Fact).target === dragon)!;
    const departure = events.find(({ kind, label, detail }) => kind === 'event' && label === 'entityDeparted' &&
      (detail as Fact).target === dragon)!;
    expect((heal.detail as Fact).amount).toBeGreaterThan(0);
    expect(heal.sequence).toBeGreaterThan(events.findLast(event => event.kind === 'damage' && event.label === '灼掠幽墟的晦翼')!.sequence);
    expect(heal.sequence).toBeLessThan(departure.sequence);
    expect(events.some(({ kind, label, detail }) =>
      kind === 'event' && label === 'entityDied' && (detail as Fact).target === dragon)).toBe(false);
  });

  it('以有伤害和削韧的爪痕结束连喷，攻击结束后只触发一次风堇 E1', () => {
    const hyacine = remembrance.players[2] as PlayerData;
    const healer = { ...owner, id: hyacine.id, profile: hyacine.id, slot: 2, natural: false };
    const target: EntityDefinition = { ...enemy(), toughness: 100, weaknesses: ['quantum'] };
    const fixture = scenario([...techniqueOpening(), { kind: 'modifier', modifier: {
      id: 'test-rain', key: 'after-rain', name: '雨过天晴', source: healer.id, holder: healer.id, stacks: 2,
    } }], target);
    const definition: BattleDefinition = { ...fixture, entities: [...fixture.entities, healer],
      profiles: [...fixture.profiles, ...hyacineProfiles(hyacine, remembrance.servants.hyacine as ServantData)] };
    const battle = new BattleRuntime(definition);
    select(battle, 'skill');
    const pending = battle.advance().window!;
    expect(pending.options.map(({ id }) => id)).toEqual(['continue', 'claw']);
    expect(() => battle.submit(pending.id, 'end')).toThrow();
    expect(battle.history().some(({ label }) => label === 'attackEnded')).toBe(false);
    const before = state(battle, target.id);
    battle.submit(pending.id, 'claw');
    const next = battle.advance();
    expect(next.diagnostic).toBeUndefined();
    expect(next.window?.origin).not.toBe('chainTarget');
    expect(next.modifiers.some(({ key }) => key === 'netherwing-breath-damage')).toBe(false);
    expect(state(battle, target.id).hp).toBeLessThan(before.hp);
    expect(before.toughness - state(battle, target.id).toughness).toBeCloseTo(servant.skills['1140701']!.toughness![1]!);
    const events = battle.history();
    const breath = events.find(({ kind, label }) => kind === 'damage' && label === '燎尽黯泽的焰息')!;
    const claw = events.find(({ kind, label }) => kind === 'damage' && label === '擘裂冥茫的爪痕')!;
    expect((claw.detail as DamageTrace).attack).toBe((breath.detail as DamageTrace).attack);
    const endings = events.filter(({ label, detail }) => label === 'attackEnded' && (detail as Fact).actor === dragon);
    const heals = events.filter(({ label, detail }) => label === 'healed' &&
      (detail as Fact).actor === healer.id && (detail as Fact).target === dragon);
    expect(endings).toHaveLength(1);
    expect(heals).toHaveLength(1);
    expect(endings[0]!.sequence).toBeGreaterThan(claw.sequence);
    expect(heals[0]!.sequence).toBeGreaterThan(endings[0]!.sequence);
    expect(events.find(({ kind, label, context }) => kind === 'event' && label === 'turnEnded' &&
      context.turn === pending.context.turn)?.sequence).toBeGreaterThan(heals[0]!.sequence);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(next);
  });

  it.each([8_501, 8_500, 8_499])('起手时生命 %i 可直接使用爪痕并结束回合', hp => {
    const definition = scenario([...techniqueOpening(), { kind: 'compute', run: view => [{
      kind: 'adjustHp', source: data.id, target: dragon,
      amount: hp - view.entities.find(({ definition }) => definition.id === dragon)!.hp,
    }] }]);
    const battle = new BattleRuntime(definition);
    const opening = select(battle, 'basic');
    expect(opening.options.map(({ id }) => id)).toEqual(['basic', 'skill']);
    expect(state(battle, dragon).hp).toBe(hp);
    battle.advance();
    expect(battle.history().filter(({ context }) => context.turn === opening.context.turn).map(({ label }) => label))
      .toEqual(expect.arrayContaining(['擘裂冥茫的爪痕', 'turnEnded']));
    expect(state(battle, dragon)).toMatchObject({ hp, lifecycle: 'alive' });
  });

  it.each([17_001, 17_000, 16_999])(
    '一次焰息前生命 %i 时，续选提供喷吐和爪痕', hp => {
      const fixture = scenario([...techniqueOpening(), { kind: 'compute', run: view => [{
        kind: 'adjustHp', source: data.id, target: dragon,
        amount: hp - view.entities.find(({ definition }) => definition.id === dragon)!.hp,
      }] }]);
      const battle = new BattleRuntime(fixture);
      select(battle, 'skill');
      const next = battle.advance();
      expect(state(battle, dragon).hp).toBe(hp - 8_500);
      expect(next.window?.options.map(({ id }) => id)).toEqual(['continue', 'claw']);
      select(battle, 'claw');
      battle.advance();
      expect(state(battle, dragon).hp).toBe(hp - 8_500);
    });

  it.each(['存活', '清波', '耗尽阶段'] as const)('寿命到期只选首喷并自动消散，敌人%s', result => {
    const target = result === '存活' ? enemy() : enemy('target', 1);
    const fixture = scenario([...techniqueOpening(), { kind: 'compute', run: view => {
      const spirit = view.entities.find(({ definition }) => definition.id === dragon)!;
      return [
        { kind: 'adjustHp', source: data.id, target: dragon, amount: spirit.maxHp - spirit.hp },
        { kind: 'counter', entity: dragon, key: 'netherwing-lifespan', amount: 1, set: true },
      ];
    } }], result === '耗尽阶段' ? { ...target, phaseHp: [1_000_000] } : target);
    const definition = result === '耗尽阶段' ? { ...fixture, stopAfterPhase: { wave: 1, entity: target.id, phase: 2 } }
      : result === '清波' ? { ...fixture, nextWaves: [{ entities: [enemy('second')] }] } : fixture;
    const battle = new BattleRuntime(definition);
    const opening = battle.advance().window!;
    expect(opening).toMatchObject({ actor: dragon, origin: 'naturalSkill' });
    expect(opening.options.map(({ id }) => id)).toEqual(['skill']);
    expect(() => battle.submit(opening.id, 'basic')).toThrow();
    battle.submit(opening.id, 'skill');
    const next = battle.advance();
    expect(next.diagnostic).toBeUndefined();
    expect(state(battle, dragon)).toMatchObject({ hp: 0, departed: true });
    const history = battle.history();
    const events = history.filter(({ context }) => context.turn === opening.context.turn);
    expect(events.filter(({ kind }) => kind === 'window').map(({ detail }) => detail)).not.toContainEqual(
      expect.objectContaining({ origin: 'chainTarget' }));
    expect(events.filter(({ label, detail }) => label === 'hpChanged' && (detail as Fact).actor === dragon &&
      (detail as Fact).target === dragon).map(({ detail }) => (detail as Fact).hp?.after)).toEqual([25_500, 17_000, 8_500, 1]);
    const hits = events.filter(({ kind, detail }) => kind === 'damage' && (detail as DamageTrace).actor === dragon);
    expect(hits).toHaveLength(result === '存活' ? 46 : 10);
    expect(new Set(hits.map(({ detail }) => (detail as DamageTrace).attack)).size).toBe(1);
    expect(events.filter(({ label }) => label === 'attackEnded')).toHaveLength(1);
    const departures = events.filter(({ label }) => label === 'entityDeparted');
    expect(departures).toHaveLength(1);
    if (result !== '存活') {
      const transition = history.find(({ label }) => label === (result === '清波' ? 'waveStarted' : 'phaseStarted'));
      expect(transition?.sequence).toBeGreaterThan(departures[0]!.sequence);
    }
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(next);
  });

  it('低生命焰息期间回到阈值以上时，撤销已预备的主动引爆', () => {
    const opening: Step[] = [...techniqueOpening(), { kind: 'compute', run: view => [{
      kind: 'adjustHp', source: data.id, target: dragon,
      amount: 8_500 - view.entities.find(({ definition }) => definition.id === dragon)!.hp,
    }] }];
    const battle = new BattleRuntime({ ...scenario(opening), fieldListeners: [{
      kind: 'damage', oncePerAttack: () => ({ source: data.id, effect: 'recover-dragon' }),
      run: fact => fact.actor === dragon ? [{ kind: 'heal', source: data.id, target: dragon, amount: 9_000 }] : [],
    }] });
    select(battle, 'skill');
    expect(battle.advance().window?.options.map(({ id }) => id)).toEqual(['continue', 'claw']);
    expect(state(battle, dragon).hp).toBeGreaterThan(8_500);
    expect(battle.history().some(({ label }) => label === '灼掠幽墟的晦翼')).toBe(false);
  });

  it('焰息耗尽唯一的首领阶段时，先收束攻击再恢复阶段，无续选窗口', () => {
    const boss = { ...enemy('boss', 1), phaseHp: [1_000_000] };
    const battle = new BattleRuntime({ ...scenario(techniqueOpening(), boss),
      stopAfterPhase: { wave: 1, entity: boss.id, phase: 2 } });
    select(battle, 'skill');
    const next = battle.advance();
    expect(next.window?.origin).not.toBe('chainTarget');
    expect(state(battle, boss.id).phase).toBe(2);
    const history = battle.history();
    const end = history.find(({ label, detail }) => label === 'attackEnded' && (detail as Fact).actor === dragon)!;
    const recovery = history.find(({ label }) => label === 'phaseStarted')!;
    expect(end.sequence).toBeLessThan(recovery.sequence);
  });

  it('焰息期间可预约终结技，爪痕完成攻击前不会执行终结技或普通追加请求', () => {
    const support: EntityDefinition = { ...owner, id: 'support', profile: 'support', name: 'support', slot: 2, natural: false,
      energyMax: 100, initialEnergy: 100 };
    const fixture = scenario(techniqueOpening());
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities, support],
      profiles: [...fixture.profiles, { id: support.profile, skills: [{
        id: 'ultimate', name: 'test-ultimate', category: 'ultimate', energyCost: 100, plan: () => [],
      }] }], fieldListeners: [{
        kind: 'damage', oncePerAttack: () => ({ source: support.id, effect: 'test-follow-up' }),
        run: fact => fact.actor === dragon ? [{ kind: 'enqueue', request: {
          kind: 'followUp', actor: support.id, label: 'test-follow-up', steps: [],
        } }] : [],
      }],
    });
    select(battle, 'skill');
    const pending = battle.advance().window!;
    battle.queueUltimate(support.id, 'ultimate', pending.id);
    select(battle, 'claw');
    expect(battle.advance().diagnostic).toBeUndefined();
    const history = battle.history();
    const end = history.find(({ label, detail }) => label === 'attackEnded' && (detail as Fact).actor === dragon)!;
    const requests = history.filter(({ kind }) => kind === 'requestStarted');
    expect(requests.map(({ label }) => label)).toEqual(expect.arrayContaining(['test-follow-up', 'support · test-ultimate']));
    expect(requests.every(({ sequence }) => sequence > end.sequence)).toBe(true);
  });

  it('在清空首波的焰息后让同一代死龙带着剩余生命进入下一波的新回合', () => {
    const fixture = scenario([...techniqueOpening(), { kind: 'advanceBatch', targets: [{ entity: owner.id, ratio: 0.5 }] }], enemy('first', 1));
    const definition: BattleDefinition = {
      ...fixture,
      profiles: fixture.profiles.map(profile => profile.id !== owner.profile ? profile : { ...profile,
        skillUse: [{ id: 'count-breath-uses', before: (_view, use) => use.actor === dragon
          ? [{ kind: 'counter', entity: dragon, key: 'test-uses', amount: 1 }] : [] }],
      }),
      nextWaves: [{ entities: [enemy('second')] }],
    };
    const battle = new BattleRuntime(definition);
    const opening = select(battle, 'skill');
    const next = battle.advance();
    expect(next.status, next.diagnostic).toBe('waiting');
    expect(next).toMatchObject({ wave: 2, window: { actor: dragon, origin: 'naturalSkill' } });
    expect(next.window?.context.turn).not.toBe(opening.context.turn);
    const trace = battle.history();
    const hits = trace.filter(entry => entry.kind === 'damage' && (entry.detail as DamageTrace).target === 'first');
    expect(hits).toHaveLength(10);
    expect(hits[0]?.detail).toMatchObject({ hpBefore: 1, hpAfter: 0 });
    expect(trace.find(entry => entry.label === 'entityDied' && (entry.detail as Fact).target === 'first')?.sequence)
      .toBeGreaterThan(hits.at(-1)!.sequence);
    expect(state(battle, dragon).counters['netherwing-breaths']).toBe(1);
    expect(state(battle, dragon).hp).toBeCloseTo(8_500 + state(battle, data.id).maxHp * 0.4, 9);
    expect(next.modifiers.some(({ key }) => key === 'netherwing-breath-damage')).toBe(false);
    expect(next.modifiers.some(({ key }) => key === 'netherwing-torch-speed')).toBe(true);
    const wave = trace.find(entry => entry.kind === 'waveStarted')!;
    expect(next.av - wave.av).toBeCloseTo(10_000 / (165 * 2), 9);
    const ownerAction = next.queue.find(item => item.entity === owner.id)!;
    expect(ownerAction.remainingAV + next.av - wave.av).toBeCloseTo(10_000 / ownerAction.effectiveSpeed, 9);
    expect(state(battle, dragon).counters['test-uses']).toBe(1);
    battle.submit(next.window!.id, 'skill');
    const resumed = battle.advance();
    expect(resumed.modifiers.find(({ key }) => key === 'netherwing-breath-damage')?.stacks).toBe(1);
    expect(state(battle, dragon).counters['netherwing-breaths']).toBe(2);
    expect(state(battle, dragon).counters['test-uses']).toBe(2);
    const points = projectSimulationPoints(battle);
    const firstWaveDamage = Number(points.find(({ anchor }) => anchor.wave === 1 && anchor.actor === dragon &&
      anchor.boundary === 'actionCompleted')?.metrics.find(metric => metric.metric === 'actionDamage')?.value);
    const afterBreath = points.find(({ anchor }) => anchor.wave === 2 && anchor.actor === dragon && anchor.windowOrigin === 'chainTarget');
    const secondWaveDamage = Number(afterBreath?.metrics.find(metric => metric.metric === 'waveActionDamage')?.value);
    expect(firstWaveDamage).toBeGreaterThan(0);
    expect(secondWaveDamage).toBeGreaterThan(0);
    expect(afterBreath?.metrics.find(metric => metric.metric === 'actionDamageToDate')?.value)
      .toBeCloseTo(secondWaveDamage);
  });

  it('清波在原回合结束前结算风堇 E1 和小伊卡天赋', () => {
    const hyacine = remembrance.players[2] as PlayerData;
    const ica = remembrance.servants.hyacine as ServantData;
    const healer = { ...owner, id: hyacine.id, profile: hyacine.id, slot: 2, natural: false };
    const spirit = { ...healer, id: 'ica:1', profile: ica.id, summoner: healer.id, slot: 3,
      stats: { ...healer.stats, heal_rate: { mode: 'split' as const, convertible: 0, converted: 0 } } };
    // Ica joins after the opening HP sacrifice so only the breath marks an ally for healing.
    const fixture = scenario([...techniqueOpening(), { kind: 'spawn', entity: spirit },
      { kind: 'modifier', modifier: { id: 'test-rain', key: 'after-rain', name: '雨过天晴',
        source: healer.id, holder: healer.id, stacks: 2 } },
    ], enemy('first', 1));
    const definition: BattleDefinition = { ...fixture, entities: [...fixture.entities, healer],
      profiles: [...fixture.profiles, ...hyacineProfiles(hyacine, ica)], nextWaves: [{ entities: [enemy('second')] }] };
    const battle = new BattleRuntime(definition);
    const before = battle.advance();
    expect(before.status, before.diagnostic).toBe('waiting');
    expect(before.window?.actor).toBe(dragon);
    const hp = state(battle, dragon).hp;
    battle.submit(before.window!.id, 'skill');
    const next = battle.advance();
    expect(next).toMatchObject({ wave: 2, window: { actor: dragon, origin: 'naturalSkill' } });
    expect(next.window?.context.turn).not.toBe(before.window!.context.turn);
    const trace = battle.history();
    const heals = trace.filter(({ label }) => label === 'healed').map(({ sequence, detail }) => ({ sequence, fact: detail as Fact }));
    const dragonHeals = heals.filter(({ fact }) => fact.target === dragon);
    expect(dragonHeals.map(({ fact }) => fact.actor)).toEqual([healer.id, spirit.id, spirit.id]);
    const wave = trace.find(entry => entry.kind === 'waveCleared')!;
    const attackEnd = trace.find(({ label }) => label === 'attackEnded')!;
    const turnEnd = trace.find(({ kind, label }) => kind === 'event' && label === 'turnEnded')!;
    expect(attackEnd.sequence).toBeLessThan(dragonHeals[0]!.sequence);
    expect(dragonHeals.at(-1)!.sequence).toBeLessThan(turnEnd.sequence);
    expect(turnEnd.sequence).toBeLessThan(wave.sequence);
    const hpCost = state(battle, spirit.id).maxHp * 0.04;
    const recovery = heals.reduce((total, { fact }) => total +
      (fact.target === dragon ? fact.amount! : fact.nominalAmount!), 0);
    expect(state(battle, dragon).hp).toBeCloseTo(hp - 8500 + hpCost + recovery, 9);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(next);
  });
});

it.each(['basic', 'skill'])('recognizes the gameplay type of dragon %s for Rainbow', id => {
  const fixture = scenario(techniqueOpening());
  const lightCone = (remembrance.players.find(p => p.id === 'hyacine') as PlayerData).lightCone!;
  const behaviors = composeEquipment({ ...data, lightCone }).filter(b => b.id === 'cone/23042');
  const battle = new BattleRuntime({ ...fixture, profiles: fixture.profiles.map(p =>
    p.id === data.id ? { ...p, behaviors } : p) });
  select(battle, id);
  for (let i = 0; i < 4; i++) {
    const state = battle.advance();
    expect(state.diagnostic).toBeUndefined();
    if (state.modifiers.some(m => m.key === 'cone-vulnerability')) break;
    if (state.window?.options.some(o => o.id === 'target')) battle.submit(state.window.id, 'target');
    else break;
  }
  expect(battle.snapshot().modifiers).toContainEqual(expect.objectContaining({
    key: 'cone-vulnerability', source: data.id, holder: 'target',
  }));
});

it('settles the Rainbow ledger once when claw ends the breath chain', () => {
  const fixture = scenario([...techniqueOpening(),
    { kind: 'skillUse', use: { actor: data.id, skill: 'skill', category: 'skill', execute: () => [] } },
  ], enemy('target', 10_000_000));
  const lightCone = (remembrance.players.find(p => p.id === 'hyacine') as PlayerData).lightCone!;
  const behaviors = composeEquipment({ ...data, lightCone }).filter(b => b.id === 'cone/23042');
  const battle = new BattleRuntime({ ...fixture, profiles: fixture.profiles.map(p =>
    p.id === data.id ? { ...p, behaviors } : p) });
  const extra = () => battle.history().filter(e => e.kind === 'damage' && e.label === '愿虹光永驻天空·附加伤害');
  select(battle, 'skill');
  select(battle, 'claw');
  expect(extra()).toHaveLength(0);
  expect(state(battle, data.id).counters['cone-hp']).toBeGreaterThan(0);
  expect(battle.advance().diagnostic).toBeUndefined();
  expect(extra()).toHaveLength(1);
  expect((extra()[0]!.detail as DamageTrace).actor).toBe(dragon);
  expect(state(battle, data.id).counters['cone-hp']).toBe(0);
});

it.each(['basic', 'skill'])('keeps %s accounting alive through attackEnded dispatch', id => {
  const fixture = scenario(techniqueOpening());
  const battle = new BattleRuntime({ ...fixture, fieldListeners: [{
    kind: 'attackEnded', oncePerAttack: () => ({ source: data.id, effect: 'end' }),
    run: fact => fact.actor === dragon ? [{ kind: 'counter', entity: data.id, key: 'ends', amount: 1 }] : [],
  }] });
  select(battle, id);
  if (id === 'skill') select(battle, 'claw');
  expect(battle.advance().diagnostic).toBeUndefined();
  expect(state(battle, data.id).counters.ends).toBe(1);
});
