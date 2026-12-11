import { describe, expect, it } from 'vitest';
import remembrance from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';
import { evaluateStats } from '../../src/stat/evaluate.js';
import type { StatKey } from '../../src/stat/types.js';

describe('物竞天择忆灵队离线数据', () => {
  it('按实机站位与秘技顺序锁定养成和开场输入', () => {
    expect(remembrance.players.map(({ slot, avatarId, eidolon, lightCone, relics }) =>
      [slot, avatarId, eidolon, lightCone.id, lightCone.rank, relics.length],
    )).toEqual([
      [1, 1407, 0, 23040, 1, 6],
      [2, 1413, 2, 23049, 1, 6],
      [3, 1409, 2, 23042, 1, 6],
      [4, 1415, 0, 24005, 5, 6],
    ]);
    expect(remembrance.opening.map(({ kind, actor, skillId }) => [kind, actor, skillId])).toEqual([
      ['technique', 'cyrene', 141507],
      ['technique', 'hyacine', 140907],
      ['technique', 'evernight', 141307],
      ['technique', 'castorice', 140707],
      ['attack', 'castorice', 140706],
    ]);
    expect(Object.values(remembrance.servants).map(({ servantId }) => servantId)).toEqual([11407, 11413, 11409, 11415]);
    expect(remembrance.players.find(({ id }) => id === 'cyrene')).not.toHaveProperty('energyMax');
  });

  it('使用相同首波版本和第二波敌方变体数据', () => {
    expect(remembrance.waves[0]).toEqual({ wave: 1, fixture: waveOne.version });
    expect(remembrance.provenance.mocSha256).toBe(waveOne.provenance.mocSha256);
    expect(remembrance.waves[1]).toMatchObject({
      wave: 2,
      summonEvent: { id: 20041, speed: 132 },
      enemies: [{
        monsterId: 5034010, level: 95, hp: 5106432.898125, spd: 237.6, toughness: 1080,
        phases: [{ phase: 1, hp: 5106432.898125 }, { phase: 2, hp: 10212865.79625 }],
      }],
      summons: [{
        monsterId: 503201002, hp: 1361715.4395, toughness: 120,
        skills: { '503201001': { params: [2, 3, 2, 3, 0.1, 0.1, 3, 5] } },
      }],
    });
    expect(remembrance.turbulence).toMatchObject({
      id: 3030149, battleEventId: 30149, params: [5, 20],
      aha: { eventId: 70001, skillId: 7000103, level: 95, baseDamage: 9398.516, damageRatio: 3, bounces: 10 },
    });
  });

  it('从脱敏后的贡献复算白值和有效属性', () => {
    const frame = evaluateStats(remembrance.players.map(
      ({ id, properties }) => createStatSeedFromPropertyContributions(id, properties),
    ));
    for (const { id, stats, white } of remembrance.players) {
      for (const [stat, value] of Object.entries(white))
        expect(frame.read({ entity: id, stat: stat as StatKey, view: 'white' })).toBe(value);
      for (const [stat, value] of Object.entries(stats))
        expect(frame.read({ entity: id, stat: stat as StatKey, view: 'effective' })).toBe(value);
    }
    expect(remembrance.provenance.snapshotSha256).toBe(waveOne.provenance.snapshotSha256);
    expect(JSON.stringify(remembrance)).not.toMatch(/"(uid|nickname|signature|detailInfo|friendCount)"\s*:/);
  });
});
