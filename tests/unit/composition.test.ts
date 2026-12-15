import { describe, expect, it } from 'vitest';
import { BattleRuntime, composeBuild, composeScenario, profileRegistry } from '../../src/index.js';
import skillPoints from '../../src/battle/data/archer-skill-points.json' with { type: 'json' };
import variants from '../../src/battle/data/progression.json' with { type: 'json' };
import level75 from '../../src/battle/data/castorice-75.json' with { type: 'json' };
import remembrance from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import type { PlayerData, ServantData } from '../../src/battle/scene-types.js';
import type { OpeningChoice } from '../../src/battle/composition.js';
import data from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { createEnemyProfiles, enemyDefinition } from '../../src/battle/profiles/enemies.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';

const scenario = data as WaveOneData;
const getBuild = (id: string) => scenario.players.find(player => player.id === id)!;
const make = (...ids: string[]) => composeScenario(profileRegistry, {
  id: 'composition-test', version: '1', points: 3, pointLimit: 5,
  party: ids.map((id, index) => ({ build: getBuild(id), slot: index + 1,
    ...(id === 'hyacine' ? { servant: scenario.servant } : {}) })),
  enemies: [enemyDefinition(scenario.enemies[0]!, 1)], enemyProfiles: createEnemyProfiles(scenario),
});

describe('角色装配', () => {
  it.each(['archer', 'sparkle', 'cerydra', 'hyacine'])('可以单独装配并开始战斗 %s', id => {
    const battle = new BattleRuntime(make(id));
    const state = battle.advance();
    expect(state.status).toBe('waiting');
    expect(state.entities.filter(actor => actor.definition.team === 'ally').map(actor => actor.definition.id)).toEqual([id]);
  });

  it.each([['sparkle', 'archer'], ['cerydra', 'hyacine', 'sparkle'], ['hyacine', 'cerydra', 'archer', 'sparkle']])
  ('保留选定站位 %s', (...ids) => {
    const party = make(...ids).entities.filter(entity => entity.team === 'ally');
    expect(party.map(entity => entity.id)).toEqual(ids);
  });

  it('拒绝重复角色和空阵容', () => {
    expect(() => make('archer', 'archer')).toThrow(/编队/);
    expect(() => make()).toThrow(/初始队伍/);
  });

  it('区分超出当前实现的星魂和非法养成', () => {
    const archer = getBuild('archer');
    expect(() => composeBuild(profileRegistry, { build: { ...archer, eidolon: 6 }, slot: 1 }))
      .toThrow(/尚未支持角色星魂效果/);
    expect(() => composeBuild(profileRegistry, { build: { ...archer, eidolon: 7 }, slot: 1 }))
      .toThrow(/角色养成无效/);
  });

  it('从遗器实例计算件数，并移除未装备和未激活行迹的属性来源', () => {
    const archer = { ...getBuild('archer') };
    delete archer.lightCone;
    const unused = { build: { ...archer, traces: archer.traces.slice(0, 5), relics: archer.relics.slice(0, 3) }, slot: 1 };
    const { entity, profiles } = composeBuild(profileRegistry, unused);
    expect(profiles[0]?.behaviors).toHaveLength(0);
    expect(entity.stats.hp?.sources?.some(source => source.source === 'lightCone' || source.source === 'trace')).toBe(false);
    expect(entity.stats.hp?.white).toBeCloseTo(1164.24);
  });

  it('错命途装备保留光锥白值，但不装配光锥能力', () => {
    const archer = getBuild('archer');
    const { entity, profiles } = composeBuild(profileRegistry, {
      build: { ...archer, lightCone: getBuild('sparkle').lightCone!,
        properties: [...archer.properties, ...getBuild('sparkle').properties.filter(p => p.source === 'lightCone')] }, slot: 1,
    });
    expect(entity.stats.hp?.white).toBeCloseTo(2116.8);
    expect(entity.stats.crit_rate?.sources?.some(source => source.source === 'lightConeAbility')).toBe(false);
    expect(profiles[0]?.behaviors?.map(behavior => behavior.id)).not.toContain('cone/21018');
  });

  it('可将舞！舞！舞！装配给另一位同命途角色', () => {
    const cerydra = getBuild('cerydra');
    const sparkle = getBuild('sparkle');
    const { profiles } = composeBuild(profileRegistry, {
      build: { ...cerydra, lightCone: sparkle.lightCone!,
        properties: [...cerydra.properties, ...sparkle.properties.filter(source => source.source === 'lightCone')] },
      slot: 1,
    });
    expect(profiles[0]?.behaviors?.map(behavior => behavior.id)).toContain('cone/21018');
  });
});

function permutations(ids: string[]): string[][] {
  return ids.length ? ids.flatMap(id => permutations(ids.filter(other => other !== id)).map(rest => [id, ...rest])) : [[]];
}

const partyIds = remembrance.players.map(p => p.id);
function entryBattle(ids: string[], omit?: string) {
  const opening: OpeningChoice[] = ids.flatMap(actor => [{ actor, kind: 'passive' }, { actor, kind: 'equipment' }]);
  for (const choice of remembrance.opening) {
    if (choice.actor !== omit || choice.kind !== 'technique') opening.push(choice as OpeningChoice);
  }
  const runtime = new BattleRuntime(composeScenario(profileRegistry, {
    id: 'entry', enemySteering: true, version: 'test', points: 3, pointLimit: 5, opening,
    party: ids.map((id, index) => ({ slot: index + 1, build: remembrance.players.find(p => p.id === id) as PlayerData,
      servant: (remembrance.servants as Record<string, ServantData>)[id]! })),
    enemies: scenario.enemies.map((e, i) => enemyDefinition(e, i + 1)), enemyProfiles: createEnemyProfiles(scenario),
  }), { mode: 'observed' });
  return runtime;
}

function openingState(ids: string[], omit?: string) {
  const runtime = entryBattle(ids, omit);
  const first = runtime.advance();
  expect(first.diagnostic).toBeUndefined();
  expect(first.active).toBe('evernight:evey:1');
  const snapshot = runtime.checkpoint('checkpoint:system:opening')!.snapshot;
  const units = snapshot.entities.filter(e => e.definition.team === 'ally').map(e => ({
    id: e.definition.id, hp: Math.round(e.hp * 1e6), max: Math.round(e.maxHp * 1e6), energy: e.energy,
    counters: Object.fromEntries(Object.entries(e.counters).filter(([key]) => key !== 'ica-healing').map(([k, v]) => [k, Math.round(v * 1e6)])),
  })).sort((a, b) => a.id.localeCompare(b.id));
  const effects = snapshot.modifiers.map(m => JSON.stringify([m.key, m.source, m.holder, m.stacks, m.lifetime])).sort();
  const healing = snapshot.entities.find(e => e.definition.id === 'hyacine')!.counters['ica-healing'];
  return { healing, common: { units, effects, order: snapshot.queue.map(q => [q.entity, q.remainingAV, q.effectiveSpeed]) } };
}

it('preserves opening effects, resources and first actor across all 24 party permutations', () => {
  const orders = permutations(partyIds);
  expect(orders).toHaveLength(24);
  const reference = openingState(orders[0]!).common;
  expect(reference.order.slice(0, 2).map(q => q[0])).toEqual(['evernight:evey:1', 'netherwing:1']);
  for (const ids of orders) {
    const { common, healing } = openingState(ids);
    expect(common, ids.join('/')).toEqual(reference);
    // Derived opening subtotal. The first observable reading is checked separately below.
    expect(healing).toBeCloseTo(ids[0] === 'hyacine' ? 28330.418589 : 28488.391092, 5);
  }
}, 30000);

it('does not invent unselected entry techniques', () => {
  expect(openingState(partyIds, 'hyacine').common.effects.some(e => e.includes('sunny-day'))).toBe(false);
  expect(openingState(partyIds, 'castorice').common.units.some(e => e.id === 'netherwing:1')).toBe(false);
});

it.each([1, 2, 3, 4])('matches the observed Ica panel before Hyacine ultimate at slot %i', slot => {
  const ids = partyIds.filter(id => id !== 'hyacine');
  ids.splice(slot - 1, 0, 'hyacine');
  const battle = entryBattle(ids);
  const select = (id: string) => {
    const state = battle.advance();
    expect(state.window?.options.some(o => o.id === id), state.diagnostic ?? state.window?.label).toBe(true);
    battle.submit(state.window!.id, id);
  };
  for (const id of ['griffin', 'unicorn', 'skill', 'continue', 'continue', 'continue',
    'unicorn', 'unicorn', 'griffin', 'griffin', 'griffin', 'griffin']) select(id);
  const dragonEnd = battle.advance().window!;
  expect(dragonEnd).toMatchObject({ kind: 'postAction', actor: 'netherwing:1' });
  battle.queueUltimate('evernight', 'ultimate', dragonEnd.id);
  for (const id of ['continue', 'griffin', 'unicorn', '402301001', 'cyrene', '402301002']) select(id);
  expect(battle.advance().window).toMatchObject({ kind: 'skill', actor: 'hyacine' });
  select('skill');
  const state = battle.advance();
  expect(state).toMatchObject({ active: 'hyacine', window: { kind: 'postAction', actor: 'hyacine' } });
  expect(battle.ultimateOptions().some(o => o.actor === 'hyacine')).toBe(true);
  const reading = battle.inspectEntity('ica:1').resources.find(r => r.id === 'cumulative-healing')!;
  expect(reading.display).toBe('integer');
  expect(Math.trunc(reading.value)).toBe(slot === 1 ? 35414 : 35572);
});

it('binds profile callbacks to an owned copy of the supplied build', () => {
  const build = structuredClone(getBuild('hyacine'));
  const definition = composeScenario(profileRegistry, {
    id: 'ownership', version: '1', points: 3, pointLimit: 5,
    party: [{ build, slot: 1, servant: scenario.servant }],
    enemies: [enemyDefinition(scenario.enemies[0]!, 1)], enemyProfiles: createEnemyProfiles(scenario),
    opening: [{ kind: 'technique', actor: build.id }],
  });
  const expected = new BattleRuntime(definition).advance();
  expect(expected.status, expected.diagnostic).toBe('waiting');
  expect(expected.modifiers.some(m => m.key === 'sunny-day')).toBe(true);
  const technique = build.skills.technique!;
  (technique.params as number[])[2] = 99;
  expect(new BattleRuntime(definition).advance()).toEqual(expected);
});

describe('均衡等级与独立生成的 75 级养成', () => {
  function start(worldLevel?: number) {
    const original = remembrance.players.find(p => p.id === 'castorice')!;
    const build = { ...original, ...level75.player } as PlayerData;
    const servant = { ...remembrance.servants.castorice, ...level75.servant } as ServantData;
    const definition = composeScenario(profileRegistry, {
      id: 'world-level', version: '1', points: 3, pointLimit: 5,
      ...(worldLevel === undefined ? {} : { worldLevel }),
      party: [{ build, servant, slot: 1 }],
      enemies: [enemyDefinition(scenario.enemies[0]!, 1)], enemyProfiles: createEnemyProfiles(scenario),
    });
    expect(definition.entities[0]!.stats.hp).toMatchObject({ white: 2844.576 });
    return new BattleRuntime(definition).advance();
  }

  it.each([[4, 29882], [5, 34000]] as const)('均衡等级 %i 选择正确上限', (worldLevel, cap) => {
    const state = start(worldLevel);
    expect(state.status, state.diagnostic).toBe('waiting');
    expect(state.entities.find(e => e.definition.id === 'castorice')!.counters.newbud).toBeCloseTo(cap * 0.3);
  });

  it('不为低等级队伍猜测均衡等级', () => {
    expect(start().diagnostic).toMatch(/均衡等级/);
    expect(() => start(-1)).toThrow(/均衡等级/);
  });
});

describe('锁定养成与静态贡献一致性', () => {
  const base = getBuild('cerydra');
  const cone = base.lightCone!;
  const assemble = (change: Partial<PlayerData>) => composeBuild(profileRegistry, {
    build: { ...base, ...change }, slot: 1,
  });
  it('替换套装并卸下光锥时从锁定贡献重算属性', () => {
    const donor = getBuild('archer');
    const bare = { ...base, relics: [] };
    delete bare.lightCone;
    const plain = composeBuild(profileRegistry, { build: bare, slot: 1 });
    expect(plain.profiles[0]!.behaviors).toHaveLength(0);
    const swapped = assemble({
      relics: donor.relics, relicSets: donor.relicSets,
      properties: [...base.properties.filter(p => !p.source.startsWith('relic')),
        ...donor.properties.filter(p => p.source.startsWith('relic'))],
    });
    expect(swapped.entity.stats.hp?.sources?.some(s => s.sourceId === '61081:1')).toBe(true);
  });

  it('支持已生成星魂的降阶，拒绝遗留高阶参数', () => {
    const build = remembrance.players.find(p => p.id === 'evernight') as PlayerData;
    const member = { slot: 1, servant: remembrance.servants.evernight as ServantData };
    const e0 = { ...build, eidolon: 0 };
    expect(() => composeBuild(profileRegistry, { ...member, build: e0 })).toThrow(/ranks/);
    expect(composeBuild(profileRegistry, { ...member, build: { ...e0, ranks: {} } }).entity.id).toBe(build.id);
  });

  it('接受锁定生成的等级、叠影及战技参数组合', () => {
    const lower = assemble(variants.lower);
    expect(lower.entity.stats.hp?.white).toBeCloseTo(2232.24);
    const skills = { ...base.skills, ...variants.skills } as PlayerData['skills'];
    expect(assemble({ skills, traces: variants.traces }).entity.level).toBe(80);
    expect(() => assemble({ traces: variants.traces })).toThrow(/快照/);
  });

  it.each([
    ['level', { level: 75 }],
    ['promotion', { promotion: 5 }],
    ['cone level', { lightCone: { ...cone, level: 75 } }],
    ['rank', { lightCone: { ...cone, rank: 1 } }],
    ['params', { lightCone: { ...cone, params: [9] } }],
    ['skill', { skills: { ...base.skills, skill: { ...base.skills.skill!, level: 1 } } }],
    ['trace', { traces: [...base.traces, { pointId: '1412999', rawLevel: 1 }] }],
    ['same TID', { relics: [...getBuild('sparkle').relics.slice(0, 4), ...base.relics.slice(4)] }],
    ['bonus', { relicSets: base.relicSets.map(s => ({ ...s, bonuses: [] })) }],
    ['contribution', { properties: base.properties.slice(1) }],
  ] as const)('拒绝过期输入 %s', (_, change) => {
    expect(() => assemble(change)).toThrow(/养成|快照/);
  });
});

it('binds captured skill coefficients and opening choices to otherwise identical replay inputs', () => {
  const build = getBuild('cerydra');
  const scene = (data: PlayerData, technique: boolean) => composeScenario(profileRegistry, {
    id: 'identity', version: 'same', party: [{ slot: 1, build: data }], points: 3, pointLimit: 5,
    enemies: [enemyDefinition(scenario.enemies[0]!, 1)], enemyProfiles: createEnemyProfiles(scenario),
    opening: technique ? [{ actor: data.id, kind: 'technique', target: data.id }] : [],
  });
  const base = scene(build, false);
  const replay = new BattleRuntime(base).exportReplay();
  const altered = scene({ ...build, traces: variants.traces,
    skills: { ...build.skills, ...variants.skills } as PlayerData['skills'] }, false);
  expect(altered.entities).toEqual(base.entities);
  expect(() => BattleRuntime.replay(altered, replay)).toThrow(/版本/);
  expect(() => BattleRuntime.replay(scene(build, true), replay)).toThrow(/版本/);
  expect(BattleRuntime.replay(scene(build, false), replay).exportReplay()).toEqual(replay);
});

it('does not trust mutations of the imported skill point index', () => {
  const build = getBuild('archer');
  const saved = skillPoints[1015].splice(0);
  try {
    expect(() => composeBuild(profileRegistry, { slot: 1, build: { ...build, traces: [] } })).toThrow(/快照/);
  } finally {
    skillPoints[1015].push(...saved);
  }
});
