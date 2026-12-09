import { describe, expect, it } from 'vitest';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';
import { evaluateStats } from '../../src/stat/evaluate.js';
import type { StatKey } from '../../src/stat/types.js';

describe('物竞天择首波离线数据', () => {
  it('按已选编队顺序匹配角色、强化形态与装备', () => {
    expect(waveOne.players.map(({ avatarId, form, eidolon, lightCone, relics }) =>
      [avatarId, form, eidolon, lightCone.id, lightCone.rank, relics.length],
    )).toEqual([
      [1015, 0, 1, 23046, 1, 6],
      [1306, 1, 0, 21018, 1, 6],
      [1412, 0, 0, 21046, 5, 6],
      [1409, 0, 2, 23042, 1, 6],
    ]);
    expect(waveOne.players[1]?.skills.skill.id).toBe(1130602);
    expect(Object.values(waveOne.servant.skills).map(({ level }) => level)).toEqual([6, 6, 6, 6]);
  });

  it('通过现有 Stat 适配器复算上游全部白值和有效属性', () => {
    const frame = evaluateStats(waveOne.players.map(
      ({ id, properties }) => createStatSeedFromPropertyContributions(id, properties),
    ));
    for (const { id, stats, white } of waveOne.players) {
      for (const [stat, value] of Object.entries(white))
        expect(frame.read({ entity: id, stat: stat as StatKey, view: 'white' })).toBe(value);
      for (const [stat, value] of Object.entries(stats))
        expect(frame.read({ entity: id, stat: stat as StatKey, view: 'effective' })).toBe(value);
    }
  });

  it('使用原始韧性、精确速度与召唤时的关卡上下文', () => {
    expect(waveOne.provenance).toMatchObject({
      gameVersion: '4.7.0', groupId: 1036, encounterId: 5512, stageId: 30126122,
      difficulty: 3, slot: 2, wave: 1,
    });
    expect(waveOne.enemies.map(({ monsterId, level, spd, toughness }) => [monsterId, level, spd, toughness]))
      .toEqual([[402302001, 95, 132, 480], [402301001, 95, 158.4, 480]]);
    expect(waveOne.enemies.map(({ rank }) => rank)).toEqual(['Elite', 'Elite']);
    expect(waveOne.summon).toMatchObject({
      monsterId: 402201001, level: 95, difficulty: 3, eliteId: 164, rank: 'MinionLv2', hp: 680857.71975, toughness: 90,
    });
  });

  it('导出只包含配装数据与来源指纹', () => {
    expect(waveOne.provenance.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(waveOne)).not.toMatch(/"(uid|nickname|signature|detailInfo|friendCount)"\s*:/);
  });
});
