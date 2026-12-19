import { describe, expect, it } from 'vitest';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import wave from '../../src/battle/data/wave-one.json' with { type: 'json' };
import remembrance from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import harmony from '../../src/battle/data/break-moc.json' with { type: 'json' };
import acheron from '../../src/battle/data/acheron-moc.json' with { type: 'json' };
import elation from '../../src/battle/data/elation-moc.json' with { type: 'json' };

const snapshots = [wave, remembrance, harmony, acheron, elation].flatMap(data => data.players as PlayerData[]);
function build(id: number, change: Partial<NormalizedCharacterBuild> = {}): NormalizedCharacterBuild {
  const p = snapshots.find(p => p.avatarId === id)!;
  return {
    key: 'test', avatarId: id, form: p.form, level: p.level, promotion: p.promotion, eidolon: p.eidolon,
    exRankIds: Object.keys(p.exRanks ?? {}).map(Number), traces: p.traces, relics: [], ...change,
  };
}
function resolved(input: NormalizedCharacterBuild) {
  const result = resolveSkills(input);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

describe('权威技能与行迹解析', () => {
  it('逐项复核所有既有角色的参数、技能点与星魂', () => {
    expect(new Set(snapshots.map(p => p.avatarId)).size).toBe(18);
    for (const snapshot of snapshots) {
      const { player } = resolved(build(snapshot.avatarId, { traces: snapshot.traces, eidolon: snapshot.eidolon }));
      expect(player.traceParameters).toEqual(snapshot.traceParameters);
      expect(player.ranks).toEqual(snapshot.ranks);
      expect(player.exRanks).toEqual(snapshot.exRanks);
      expect(player.energyMax).toEqual(snapshot.energyMax);
      for (const [key, skill] of Object.entries(snapshot.skills)) {
        expect(skill).toMatchObject(player.skills[key]!);
      }
    }
  });

  it('8006 升降阶只应用一次 SkillID 对应的星魂增级，并重新读取参数', () => {
    for (const eidolon of [6, 5, 4, 3, 2, 1, 0]) {
      const { player, levels } = resolved(build(8006, { eidolon }));
      const { basic, skill, ultimate, talent } = player.skills;
      expect([basic!.level, skill!.level, ultimate!.level, talent!.level]).toEqual([
        eidolon >= 5 ? 4 : 3, eidolon >= 3 ? 7 : 5, eidolon >= 5 ? 10 : 8, eidolon >= 3 ? 12 : 10,
      ]);
      expect(ultimate!.params).toEqual([3, 1, eidolon >= 5 ? 0.3 : 0.2625]);
      expect(levels.find(row => row.skillId === 800603)).toMatchObject({
        raw: 8, delta: eidolon >= 5 ? 2 : 0, source: '8006003',
      });
    }
  });

  it('保留升格的不同等级，并隔离解析实例与权威表', () => {
    const input = build(1511);
    const first = resolved(input).player;
    expect(first.ascension?.[0]).toMatchObject({ id: 151129, level: 1, params: [0.1, 0.3, 0.12] });
    const changed = first.ascension![1]!.params as number[];
    changed[0] = 999;
    expect(resolved(input).player.ascension?.[1]).toMatchObject({ id: 151129, level: 2, params: [0.1, 0.6, 0.2] });
  });

  it('75 级遐蝶及忆灵按所属点位解析，星魂只提高指定忆灵技能', () => {
    const traces = build(1407).traces.map(t => t.pointId === '1407301' ? { ...t, rawLevel: 1 } : t);
    const { servant, levels } = resolved(build(1407, { level: 75, eidolon: 5, traces }));
    expect(servant?.level).toBe(75);
    expect(servant?.skills['1140701']).toMatchObject({ level: 2, params: [0.24] });
    expect(levels.find(row => row.skillId === 1140710)).toMatchObject({ raw: 1, delta: 0, source: '1407301' });
    expect(levels.find(row => row.skillId === 1140701)).toMatchObject({ raw: 1, delta: 1, source: '1407301' });
  });

  it('刻律德菈在历史目录外解析多个战技等级', () => {
    for (const [rawLevel, multiplier] of [[4, 0.468], [7, 0.585], [8, 0.63]] as const) {
      const traces = build(1412).traces.map(t => t.pointId === '1412002' ? { ...t, rawLevel } : t);
      expect(resolved(build(1412, { traces })).player.skills.skill!.params[0]).toBe(multiplier);
    }
  });

  it('区分额外星魂和常规星魂，拒绝重复与跨角色配置', () => {
    expect(resolved(build(1308)).player.exRanks).toEqual({ '130801': [3, 1, 1, 0.8] });
    expect(resolved(build(1308, { exRankIds: [] })).player.exRanks).toBeUndefined();
    expect(resolveSkills(build(1308, { exRankIds: [130801, 130801] })).ok).toBe(false);
    expect(resolveSkills(build(1015, { exRankIds: [130801] })).ok).toBe(false);
  });

  it('拒绝点位缺失、跨形态、重复、前置未解锁、等级超限或晋阶不足', () => {
    const { traces } = build(1412);
    for (const change of [
      { traces: [] }, { traces: build(1306).traces }, { traces: [...traces, traces[0]!] },
      { traces: traces.filter(t => t.pointId !== '1412101') }, { promotion: 0 },
      { traces: traces.map(t => t.pointId === '1412002' ? { ...t, rawLevel: 11 } : t) },
    ]) {
      expect(resolveSkills(build(1412, change))).toMatchObject({ ok: false, diagnostics: [{ status: 'invalid' }] });
    }
  });
});
