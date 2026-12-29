import { diagnostic, type NormalizedCharacterBuild, type ResolvedCharacterBuild, type Result } from './build-contract.js';
import type { PlayerData, ServantData, SkillData } from './scene-types.js';
import source from './data/player-skills.json' with { type: 'json' };
import phaseSixFour from './data/player-phase-six-four.json' with { type: 'json' };

type SkillSeries = { id: number, key: string, point?: string, levels: SkillData[] };
type TraceRow = { promotion: number, requires: number[], params: number[] };
interface Form {
  id: string;
  name: string;
  path: string;
  element: PlayerData['element'];
  energyMax?: number;
  skills: SkillSeries[];
  ascension: SkillData[];
  ranks: { id: number, params: number[], delta: Record<string, number> }[];
  exRanks: Record<string, number[]>;
  traces: Record<string, TraceRow[]>;
  servant?: Omit<ServantData, 'skills'> & { skills: SkillSeries[] };
}

const forms = { ...source.forms, ...phaseSixFour.forms } as Record<string, Form>;
type Resolution = {
  player: Omit<PlayerData, 'properties' | 'stats' | 'lightCone' | 'relics' | 'relicSets'>;
  servant?: ServantData;
  levels: ResolvedCharacterBuild['levels'];
};

/** The point level is the raw Enka level. Its own parameters never use rank bonuses. */
export function resolveSkills(input: NormalizedCharacterBuild): Result<Resolution> {
  const { avatarId, form, level, promotion, eidolon, traces, exRankIds } = input;
  const identity = `${avatarId}/${form}`;
  const definition = forms[identity];
  function fail(code: string, path: string, id: number | string, reason: string,
    status: 'invalid' | 'unsupported' = 'invalid'): Result<Resolution> {
    return { ok: false, diagnostics: [diagnostic(input, status, code, path, id, reason)] };
  }
  if (!definition) {
    if (!source.avatars.includes(identity) && source.avatars.some(key => key.startsWith(`${avatarId}/`))) {
      return fail('UNKNOWN_FORM', 'form', identity, '该角色没有此强化形态');
    }
    return fail('NO_PROFILE', 'avatarId', identity, '当前版本尚未支持此角色形态', 'unsupported');
  }
  if (!Number.isInteger(eidolon) || eidolon < 0 || eidolon > definition.ranks.length) {
    return fail('EIDOLON_RANGE', 'eidolon', identity, '星魂等级超出角色范围');
  }
  const unlocked = definition.ranks.slice(0, eidolon);
  const ranks = Object.fromEntries(unlocked.map(row => [row.id, row.params]));
  const exRanks: Record<string, number[]> = {};
  for (const [index, id] of exRankIds.entries()) {
    const params = definition.exRanks[id];
    if (!Number.isSafeInteger(id) || !params || Object.hasOwn(exRanks, id)) {
      return fail('EX_RANK', `exRankIds[${index}]`, id, '额外星魂重复或不属于此角色');
    }
    exRanks[id] = params;
  }
  const rawLevels = new Map<string, number>();
  const traceParameters: Record<string, number[]> = {};
  for (const [index, { pointId, rawLevel }] of traces.entries()) {
    const path = `traces[${index}]`;
    if (rawLevels.has(pointId) || !Object.hasOwn(definition.traces, pointId)) {
      return fail('TRACE_ID', path + '.pointId', pointId, '行迹重复或不属于此角色形态');
    }
    rawLevels.set(pointId, rawLevel);
    if (rawLevel === 0) continue;
    const row = definition.traces[pointId]?.[rawLevel - 1];
    if (!Number.isInteger(rawLevel) || !row || promotion < row.promotion) {
      return fail('TRACE_LEVEL', path + '.rawLevel', pointId, '行迹原始等级非法或晋阶不足');
    }
    const missing = row.requires.find(id => !traces.some(t => t.pointId === String(id) && t.rawLevel > 0));
    if (missing) return fail('TRACE_PREREQUISITE', path, pointId, `缺少前置行迹 ${missing}`);
    traceParameters[pointId] = row.params;
  }

  const skills: Record<string, SkillData> = {};
  const owned: Record<string, SkillData> = {};
  const levels: Resolution['levels'][number][] = [];
  for (const [series, target] of [[definition.skills, skills], [definition.servant?.skills ?? [], owned]] as const) {
    for (const { point, levels: rows, id, key } of series) {
      const raw = (point ? rawLevels.get(point) : undefined) ?? (rows.length === 1 ? 1 : undefined);
      if (!raw) return fail('SKILL_POINT', 'traces', id, `缺少技能点位 ${point} 的原始等级`);
      const delta = unlocked.reduce((sum, rank) => sum + (rank.delta[id] ?? 0), 0);
      const effective = raw + delta;
      const row = rows[effective - 1];
      if (row?.level !== effective) {
        return fail('SKILL_DATA', 'traces', id, `缺少有效等级 ${effective} 的技能参数`, 'unsupported');
      }
      levels.push({ skillId: id, raw, delta, effective, source: point ?? 'fixed' });
      target[key] = row;
    }
  }
  const { id, name, path, element, energyMax, ascension, servant } = definition;
  // Keep every exported array independent of the static JSON and other instances.
  return { ok: true, diagnostics: [], value: structuredClone({
    player: {
      id, name, avatarId, form, level, promotion, eidolon, path, element, traces, skills, ranks, traceParameters,
      ...(energyMax === undefined ? {} : { energyMax }), ...(exRankIds.length ? { exRanks } : {}),
      ...(ascension.length ? { ascension } : {}),
    },
    ...(servant ? { servant: { ...servant, level, skills: owned } } : {}), levels,
  }) };
}
