import { expect, it } from 'vitest';
import { importLocal, parseBuild } from '../../src/battle/import-local.js';

const sample = {
  avatarId: 1308, level: 80, promotion: 6, enhancedId: 1, exRankList: [130801],
  skillTreeList: [{ pointId: 1308001, level: 3 }], equipment: { tid: 23042, level: 60, promotion: 5, rank: 2 },
  relicList: [{ tid: 51011, type: 1, mainAffixId: 1, subAffixList: [{ affixId: 2, cnt: 1 }] }],
};
function library(avatarDetailList: unknown[], extra = {}) {
  const result = importLocal({ uid: 'private-id', detailInfo: { nickname: 'private-name', avatarDetailList, ...extra } });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
it('isolates malformed entries and builds with identical avatar IDs', () => {
  const book = library([sample, { ...sample, level: -1 }, { ...sample, equipment: null, relicList: [] }]);
  expect(book.worldLevel).toBeUndefined();
  expect(JSON.stringify(book)).not.toContain('private');
  const [first, bad, third] = book.entries;
  expect(bad).toMatchObject({ ok: false, diagnostics: [{ path: 'detailInfo.avatarDetailList[1].level' }] });
  if (!first?.ok || !third?.ok) throw new Error('missing entry');
  expect(first.value).toMatchObject({ form: 1, exRankIds: [130801], lightCone: { promotion: 5 },
    traces: [{ rawLevel: 3 }], relics: [{ level: 0, subAffixes: [{ step: 0 }] }] });
  expect(first.value.key).not.toBe(third.value.key);
  expect(third.value.lightCone).toBeUndefined();
  expect(third.value.relics).toEqual([]);
  expect(parseBuild(first.value)).toEqual(first);
  expect(library([], { worldLevel: 0 }).worldLevel).toBe(0);
});
it('validates required fields, promotion boundaries and derived values', () => {
  expect(importLocal({})).toMatchObject({ ok: false });
  const [first, second, missing] = library([4, 5, 6].map(promotion => ({ ...sample, promotion, level: 60 }))).entries;
  expect(first?.ok && second?.ok).toBe(true);
  expect(missing?.ok).toBe(false);
  if (!first?.ok) throw new Error('missing entry');
  for (const key of ['properties', 'skills', 'ascension', 'stats', 'traceParameters']) {
    expect(parseBuild({ ...first.value, [key]: [] })).toMatchObject({ ok: false });
  }
  expect(parseBuild({ ...first.value, lightCone: { ...first.value.lightCone, params: [] } }).ok).toBe(false);
  expect(parseBuild({ ...first.value, version: 'future' })).toMatchObject({
    ok: false, diagnostics: [{ status: 'unsupported' }],
  });
  expect(library([{ ...sample, skillTreeList: undefined }]).entries[0]?.ok).toBe(false);
});
