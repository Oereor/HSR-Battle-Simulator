import { inputFingerprint } from './replay-identity.js';
import { buildVersion, diagnostic } from './build-contract.js';
import type { NormalizedCharacterBuild, Result } from './build-contract.js';

type Row = Record<string, unknown>;
export interface LocalLibrary {
  worldLevel?: number;
  entries: readonly Result<NormalizedCharacterBuild>[];
}

class FieldError extends Error {}
function object(value: unknown, path: string, keys?: string): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new FieldError(path);
  if (keys) for (const key of Object.keys(value))
    if (!keys.split(' ').includes(key)) throw new FieldError(path + '.' + key);
  return value as Row;
}
function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new FieldError(path);
  return Array.from(value);
}
function integer(value: unknown, path: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw new FieldError(path);
  return value;
}
function numericKey(value: unknown, path: string): string {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) throw new FieldError(path);
  return String(integer(Number(value), path, 1));
}
function failure(error: unknown, key: string, id: number): Result<never> {
  if (!(error instanceof FieldError)) throw error;
  return { ok: false, diagnostics: [diagnostic({ key }, 'invalid', 'input.field', error.message, id,
    '字段缺失、越界、格式非法或包含非输入字段', '仅提供原始养成字段并核对该字段类型与范围')] };
}

// Project Enka fields permissively, but accept only declared fields at the normalized trust boundary.
export function parseBuild(raw: unknown, index?: number): Result<NormalizedCharacterBuild> {
  const enka = index !== undefined;
  const root = enka ? 'detailInfo.avatarDetailList[' + index + ']' : 'build';
  let key = enka ? 'local-' + index : 'build';
  let avatarId = 0;
  const row = (v: unknown, p: string, keys: string) => object(v, p, enka ? undefined : keys);
  const optional = (v: unknown) => enka && v === undefined ? 0 : v;
  try {
    const a = row(raw, root, 'version key avatarId form level promotion eidolon exRankIds traces lightCone relics');
    if (!enka) {
      if (typeof a.key !== 'string' || !a.key.trim()) throw new FieldError(root + '.key');
      key = a.key;
    }
    avatarId = integer(a.avatarId, root + '.avatarId', 1);
    if (!enka && a.version !== undefined && a.version !== buildVersion) {
      if (typeof a.version !== 'string') throw new FieldError(root + '.version');
      return { ok: false, diagnostics: [diagnostic({ key, version: a.version }, 'unsupported',
        'input.version', 'build.version', avatarId, '当前目录无法解析此数据版本')] };
    }
    const form = enka ? 'enhancedId' : 'form';
    const rank = enka ? 'rank' : 'eidolon';
    const cone = enka ? 'equipment' : 'lightCone';
    const gear = enka ? 'relicList' : 'relics';
    const points = enka ? 'skillTreeList' : 'traces';
    const extra = enka ? 'exRankList' : 'exRankIds';
    const level = integer(a.level, root + '.level', 1, 80);
    const promotion = integer(optional(a.promotion), root + '.promotion', 0, 6);
    if (level > 20 + promotion * 10 || (promotion && level < 10 + promotion * 10))
      throw new FieldError(root + '.promotion');
    let lightCone: NormalizedCharacterBuild['lightCone'];
    if (a[cone] !== undefined && !(enka && a[cone] === null)) {
      const path = root + '.' + cone;
      const c = row(a[cone], path, 'id level promotion rank');
      const tid = enka ? 'tid' : 'id';
      lightCone = { id: integer(c[tid], path + '.' + tid, 1), level: integer(c.level, path + '.level', 1, 80),
        promotion: integer(optional(c.promotion), path + '.promotion', 0, 6), rank: integer(c.rank, path + '.rank', 1, 5) };
    }
    const traces = list(a[points], root + '.' + points).map((v, i) => {
      const p = root + '.' + points + '[' + i + ']';
      const t = row(v, p, 'pointId rawLevel');
      const field = enka ? 'level' : 'rawLevel';
      return { pointId: enka ? String(integer(t.pointId, p + '.pointId', 1)) : numericKey(t.pointId, p + '.pointId'),
        rawLevel: integer(t[field], p + '.' + field) };
    });
    const exRankIds = list(enka ? a[extra] ?? [] : a[extra], root + '.' + extra)
      .map((v, i) => integer(v, root + '.' + extra + '[' + i + ']', 1));
    const relics = list(enka ? a[gear] ?? [] : a[gear], root + '.' + gear).map((v, i) => {
      const p = root + '.' + gear + '[' + i + ']';
      const r = row(v, p, 'tid type level mainAffixId subAffixes');
      const subs = enka ? 'subAffixList' : 'subAffixes';
      const subAffixes = list(enka ? r[subs] ?? [] : r[subs], p + '.' + subs).map((entry, j) => {
        const path = p + '.' + subs + '[' + j + ']';
        const s = row(entry, path, 'affixId cnt step');
        return { affixId: integer(s.affixId, path + '.affixId', 1), cnt: integer(s.cnt, path + '.cnt', 1),
          step: integer(optional(s.step), path + '.step') };
      });
      return { tid: enka ? String(integer(r.tid, p + '.tid', 1)) : numericKey(r.tid, p + '.tid'),
        type: integer(r.type, p + '.type', 1, 6), level: integer(optional(r.level), p + '.level', 0, 15),
        mainAffixId: integer(r.mainAffixId, p + '.mainAffixId', 1), subAffixes };
    });
    const value = { key, version: buildVersion, avatarId, level, promotion,
      form: integer(optional(a[form]), root + '.' + form), eidolon: integer(optional(a[rank]), root + '.' + rank, 0, 6),
      exRankIds, traces, relics, ...(lightCone ? { lightCone } : {}) };
    if (enka) value.key += '-' + inputFingerprint(value);
    return { ok: true, diagnostics: [], value };
  } catch (error) { return failure(error, key, avatarId); }
}

export function importLocal(raw: unknown): Result<LocalLibrary> {
  try {
    const detail = object(object(raw, 'root').detailInfo, 'detailInfo');
    const world = detail.worldLevel;
    const entries = list(detail.avatarDetailList, 'detailInfo.avatarDetailList').map(parseBuild);
    return { ok: true, diagnostics: [], value: { entries, ...(world === undefined ? {} :
      { worldLevel: integer(world, 'detailInfo.worldLevel', 0, 6) }) } };
  } catch (error) { return failure(error, 'library', 0); }
}
