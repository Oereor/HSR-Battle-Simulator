import { describe, expect, it } from 'vitest';
import { composeBuild } from '../../src/battle/composition.js';
import scene from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { profileRegistry } from '../../src/battle/profiles/allies.js';
import { verifyPresetV1 } from '../../src/battle/progression.js';
import type { PlayerData } from '../../src/battle/scene-types.js';

const players = scene.players as PlayerData[];
const player = (avatarId: number) => players.find(p => p.avatarId === avatarId)!;

describe('漆黑残响的锁定输入', () => {
  it('保留实际形态、星魂、光锥和技能等级，过滤账号标识', () => {
    expect(players.map(({ avatarId, form, eidolon, lightCone, skills }) => [
      avatarId, form, eidolon, lightCone?.id, lightCone?.rank,
      ...['basic', 'skill', 'ultimate', 'talent'].map(key => skills[key]?.level),
    ])).toEqual([
      [1310, 1, 1, 23025, 1, 6, 10, 10, 10],
      [1321, 0, 0, 21015, 5, 3, 6, 10, 10],
      [1225, 0, 0, 24003, 5, 3, 10, 8, 10],
      [8006, 0, 6, 21056, 2, 4, 7, 10, 12],
    ]);
    expect(player(1310).skills.enhancedSkill).toMatchObject({ id: 1131009, level: 10 });
    expect(JSON.stringify(scene)).not.toMatch(/"(uid|nickname|signature|detailInfo|friendCount)"\s*:/);
  });

  it('绑定节点一的两波敌人和召唤候选，保留原始精度与内部韧性', () => {
    expect(scene.provenance).toMatchObject({ groupId: 1037, encounterId: 5612, stageId: 30127121, slot: 1 });
    expect(scene.waves).toMatchObject([
      { wave: 1, enemies: [
        { monsterId: 5013010, hp: 4462236.7479, toughness: 360 },
        { monsterId: 4033030, hp: 3718530.62325, toughness: 480 },
      ], summons: [{ monsterId: 403205002, eliteConfidence: 'inferred' }] },
      { wave: 2, enemies: [{ monsterId: 3024030, level: 95, hp: 19832163.324, toughness: 600,
        toughnessStatus: 'runtime-unclear' }], summons: [{ monsterId: 8022012, eliteConfidence: 'inferred' }] },
    ]);
    expect(scene.turbulence).toMatchObject({ id: 3030150, battleEventId: 30150, params: [0.5, 1, 15, 0.12, 0.02, 0.012] });
  });

  it.each(players)('从锁定贡献重建 $id，验证四名角色的形态与独立装配', build => {
    const renamed = { ...build, id: 'other', stats: { hp: 1 } };
    const checked = verifyPresetV1(renamed);
    expect(checked.stats).toEqual(build.stats);
    expect(checked.id).toBe('other');
    expect(checked.skills).not.toBe(build.skills);
    expect(composeBuild(profileRegistry, { slot: 1, build }).entity.avatarId).toBe(build.avatarId);
  });

  it('只允许沿用有效技能等级一致的低星魂快照', () => {
    const trailblazer = player(8006);
    const lower = (eidolon: number) => ({ ...trailblazer, eidolon, minimumSkillEidolon: 0,
      ranks: Object.fromEntries(Object.entries(trailblazer.ranks).slice(0, eidolon)) });
    expect(verifyPresetV1(lower(5)).eidolon).toBe(5);
    expect(() => verifyPresetV1(lower(4))).toThrow(/avatar\/skills/);
    expect(() => verifyPresetV1({ ...trailblazer, eidolon: 5 })).toThrow(/ranks/);
  });

  it('同命途角色可以交换光锥，静态属性必须来自新光锥', () => {
    const dahlia = player(1321);
    const fugue = player(1225);
    const swap = { ...dahlia, lightCone: fugue.lightCone! };
    expect(() => verifyPresetV1(swap)).toThrow(/properties/);
    const properties = [...dahlia.properties.filter(p => !p.source.startsWith('lightCone')),
      ...fugue.properties.filter(p => p.source.startsWith('lightCone'))];
    expect(verifyPresetV1({ ...swap, properties }).stats.break_dmg).toBeCloseTo(dahlia.stats.break_dmg! + 0.4);
  });

  it('拒绝错误形态、伪造的强化技能、行迹和相同 TID 的不同遗器贡献', () => {
    const firefly = player(1310);
    const forged = (change: Partial<PlayerData>) => () => verifyPresetV1({ ...firefly, ...change });
    expect(forged({ form: 0 })).toThrow(/avatar\/skills/);
    expect(forged({ skills: { ...firefly.skills, enhancedSkill: firefly.skills.skill! } })).toThrow(/avatar\/skills/);
    expect(forged({ traces: firefly.traces.filter(t => t.pointId !== '11310002') })).toThrow(/avatar\/skills/);
    expect(forged({ relics: player(1321).relics })).toThrow(/properties/);
    expect(forged({ lightCone: { ...firefly.lightCone!, rank: 5 } })).toThrow(/lightCone/);
  });
});
