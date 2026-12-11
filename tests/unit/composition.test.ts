import { describe, expect, it } from 'vitest';
import { BattleRuntime, composeBuild, composeScenario, profileRegistry } from '../../src/index.js';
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
    const unused = { build: { ...archer, traces: [], relics: archer.relics.slice(0, 3) }, slot: 1 };
    const { entity, profiles } = composeBuild(profileRegistry, unused);
    expect(profiles[0]?.behaviors).toHaveLength(0);
    expect(entity.stats.hp?.sources?.some(source => source.source === 'lightCone' || source.source === 'trace')).toBe(false);
    expect(entity.stats.hp?.white).toBeCloseTo(1164.24);
  });

  it('错命途装备保留光锥白值，但不装配光锥能力', () => {
    const archer = getBuild('archer');
    const { entity, profiles } = composeBuild(profileRegistry, {
      build: { ...archer, lightCone: { ...archer.lightCone!, path: 'Shaman' } }, slot: 1,
    });
    expect(entity.stats.hp?.white).toBeCloseTo(2116.8);
    expect(entity.stats.crit_rate?.sources?.some(source => source.source === 'lightConeAbility')).toBe(false);
    expect(profiles[0]?.behaviors?.map(behavior => behavior.id)).not.toContain('cone/23046');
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
