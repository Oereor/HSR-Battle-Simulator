import { describe, expect, it } from 'vitest';
import { emptyLibrary, importLibrary, moveParty, validateLibrary } from '../../src/app/library.js';
import { instantiateCharacter } from '../../src/battle/profiles/player-catalog.js';
import { syntheticEnka } from '../fixtures/configuration.js';

describe('local normalized character library', () => {
  it('keeps every imported build, assigns stable private-free keys and uses the formal resolver', () => {
    let id = 0;
    const source = syntheticEnka(1306, 1409, 1306);
    const first = importLibrary(source, () => String(++id));
    const second = importLibrary(source, () => String(++id));
    expect(first.errors).toEqual([]);
    expect(first.entries).toHaveLength(3);
    expect(new Set([...first.entries, ...second.entries].map(e => e.build.key)).size).toBe(6);
    for (const entry of first.entries) expect(instantiateCharacter(entry.build, 1, 6).ok).toBe(true);
    expect(JSON.stringify(first)).not.toContain('SYNTHETIC-ACCOUNT-MARKER');
    expect(JSON.stringify(first)).not.toContain('skillTreeList');
  });
  it('reports a bad entry without losing good entries and rejects a malformed file', () => {
    const raw = syntheticEnka(1306, 1409);
    raw.detailInfo.avatarDetailList[1]!.level = -1;
    const result = importLibrary(raw);
    expect(result.entries).toHaveLength(1);
    expect(result.errors).toHaveLength(1);
    expect(() => importLibrary({})).toThrow();
  });
  it('restores only normalized persisted fields and preserves identities through reordering', () => {
    let n = 0;
    const entries = importLibrary(syntheticEnka(1306, 1409), () => String(++n)).entries;
    const party = entries.map((e, i) => ({ key: e.build.key, slot: i + 1 }));
    const original = { ...emptyLibrary(), entries, draft: { ...emptyLibrary().draft, party } };
    const restored = validateLibrary(JSON.parse(JSON.stringify({ ...original, uid: 'discarded' })));
    expect(restored).toEqual(original);
    const moved = moveParty(party, party[0]!.key, 1);
    expect(moved.find(p => p.key === party[0]!.key)?.slot).toBe(2);
    expect(restored.entries).toEqual(entries);
    expect(moveParty(party, party[0]!.key, -1)).toBe(party);
    expect(() => validateLibrary({ ...original, schema: 2 })).toThrow();
    expect(() => validateLibrary({ ...original, draft: { ...original.draft, party: [...party, party[0]] } })).toThrow();
  });
  it('retains unsupported basic builds without pretending they can fight', () => {
    const raw = syntheticEnka(1306);
    raw.detailInfo.avatarDetailList[0]!.avatarId = 999999;
    const result = importLibrary(raw);
    expect(result.entries).toHaveLength(1);
    const support = instantiateCharacter(result.entries[0]!.build, 1, 6);
    expect(support.ok).toBe(false);
    expect(support.diagnostics.some(d => d.affectsResult)).toBe(true);
  });
});
