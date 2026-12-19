import { describe, expect, it } from 'vitest';
import legacyElation from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import legacyRemembrance from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import manifest from '../../src/battle/data/stage-manifest.json' with { type: 'json' };

describe('版本锁定的关卡与敌方数据', () => {
  it('从四个节点保留完整初始波次、位置及可追踪 occurrence', () => {
    expect(manifest.stages.map(stage => [stage.stageId, stage.floorId, stage.node,
      stage.waves.map(wave => wave.map(enemy => enemy.monsterId))])).toEqual([
      [30126122, 5512, 2, [[402302001, 402301001], [5034010]]],
      [30127121, 5612, 1, [[5013010, 4033030], [3024030]]],
      [30127122, 5612, 2, [[4013010, 5023020], [4014020]]],
      [30127123, 5612, 3, [[5023010, 3003050], [5014020]]],
    ]);
    expect(new Set(manifest.enemies.map(enemy => enemy.monsterId)).size).toBe(22);
    for (const stage of manifest.stages) {
      const records = new Map(stage.occurrences.map(enemy => [enemy.occurrenceId, enemy]));
      expect(records.size).toBe(stage.occurrences.length);
      stage.waves.forEach((wave, index) => wave.forEach(enemy => {
        expect(records.get(enemy.occurrenceId)).toMatchObject({
          wave: index + 1, slot: enemy.slot, monsterId: enemy.monsterId,
        });
      }));
    }
    const [first, , shared] = manifest.stages;
    const unicorn = first?.occurrences.find(enemy => enemy.monsterId === 402302001);
    const griffin = first?.occurrences.find(enemy => enemy.monsterId === 402301001);
    expect(unicorn).toMatchObject({ markPartnerOccurrenceId: griffin?.occurrenceId });
    expect(griffin).toMatchObject({ markPartnerOccurrenceId: unicorn?.occurrenceId, data: { initialAgRatio: 0.5 } });
    const owner = shared?.occurrences.find(enemy => enemy.monsterId === 4014020);
    expect(shared?.occurrences.find(enemy => enemy.monsterId === 4014012)).toMatchObject({
      hpOwnerOccurrenceId: owner?.occurrenceId,
      actionFollower: { occurrenceId: owner?.occurrenceId, interval: 2 },
      context: { hpReason: 'unresolved-shared-membership' },
    });
  });

  it('以召唤者上下文保留基础数值，并单独记录召唤技能倍率', () => {
    const archer = manifest.stages.find(stage => stage.stageId === 30127121)?.occurrences
      .find(enemy => enemy.monsterId === 403205002);
    expect(manifest.enemies.find(enemy => enemy.monsterId === 403205002)?.variant.eliteGroup).toBe(1);
    expect(archer).toMatchObject({
      context: { hardLevelGroup: 3, eliteGroup: 166, level: 95, source: 'summoner-occurrence' },
      data: { hp: 743706.12465, spd: 204.6, toughness: 90 },
      skillMultipliers: { skillId: 403303002, hp: 0.7, atk: 0.8 },
    });
    const elationOccurrences = manifest.stages.find(stage => stage.stageId === 30127123)?.occurrences;
    const initial = elationOccurrences?.find(enemy => enemy.monsterId === 5023010);
    const start = elationOccurrences?.find(enemy => enemy.monsterId === 5023011);
    const end = elationOccurrences?.find(enemy => enemy.monsterId === 5023012);
    expect(start).toMatchObject({ summonerOccurrenceId: initial?.occurrenceId, context: { eliteGroup: 175 } });
    expect(end).toMatchObject({ summonerOccurrenceId: start?.occurrenceId, context: { eliteGroup: 175 } });
    expect(start?.context).toHaveProperty('evidence', expect.arrayContaining([
      expect.stringMatching(/Monster_XP_Elite02_03_Ability\.json#\/AbilityList\//),
    ]));
  });

  it('保留锁定场地辅助事件参数', () => {
    const remembrance = manifest.stages.find(stage => stage.stageId === 30126122);
    expect(remembrance?.environment).toHaveProperty('aha', legacyRemembrance.turbulence.aha);
    expect(remembrance).toHaveProperty('fallenSummonEventSpeed', legacyRemembrance.waves[1]?.summonEvent?.speed);
    const elation = manifest.stages.find(stage => stage.stageId === 30127123);
    expect(elation).toHaveProperty('pamEvents', legacyElation.pamEvents);
    expect(elation).toHaveProperty('activityDefaults', { invasionLevel: 3, supportLevel: 3, elationBaseSpeed: 94 });
  });
});
