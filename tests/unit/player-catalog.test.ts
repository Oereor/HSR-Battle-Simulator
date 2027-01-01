import { describe, expect, it } from 'vitest';
import { BattleRuntime, composeBuild, composePlayerScenario, instantiateCharacter, profileRegistry, resolveCharacter,
  supportStatus, type NormalizedCharacterBuild, type PlayerData, type Result } from '../../src/index.js';
import wave from '../../src/battle/data/wave-one.json' with { type: 'json' };
import memory from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import elation from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import breakTeam from '../../src/battle/data/break-moc.json' with { type: 'json' };
import acheron from '../../src/battle/data/acheron-moc.json' with { type: 'json' };
import { createEnemyProfiles, enemyDefinition } from '../../src/battle/profiles/enemies.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';

const snapshots = [...wave.players, ...memory.players, ...elation.players, ...breakTeam.players, ...acheron.players] as PlayerData[];
const ids = [...new Set(snapshots.map(p => p.avatarId))];
const stage = () => ({
  id: 'progression', version: '1', points: 3, pointLimit: 5, worldLevel: 6,
  enemies: [enemyDefinition((wave as WaveOneData).enemies[0]!, 1)], enemyProfiles: createEnemyProfiles(wave as WaveOneData),
});
function naked(avatarId: number): NormalizedCharacterBuild {
  const { id, traces, form } = snapshots.find(p => p.avatarId === avatarId)!;
  return { key: id, avatarId, level: 76, promotion: 6, eidolon: 0, exRankIds: [], form, traces, relics: [] };
}
function unwrap<T>(result: Result<T>) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}
function team(...avatars: number[]) {
  return avatars.map((avatar, i) => ({ slot: i + 1, build: naked(avatar) }));
}

describe('general player assembly', () => {
  it.each([[21056, 1306, 1412], [23042, 1409, 1413], [23049, 1413, 1415]])(
    'allows mixed S1 and S5 wearers of %i through party assembly', (id, a, b) => {
      const party = team(a, b).map(({ slot, build }) => ({ slot, build: {
        ...build, lightCone: { id, rank: slot === 1 ? 1 : 5, promotion: 6, level: 80 },
      } }));
      const result = composePlayerScenario(party, stage());
      expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
      expect(supportStatus(result.diagnostics)).toBe('full');
    });
  it.each(ids)('runs a non-preset E0 solo and isolates a second runtime for %i', avatar => {
    const definition = unwrap(composePlayerScenario(team(avatar), stage()));
    const a = new BattleRuntime(definition);
    const b = new BattleRuntime(definition);
    const before = JSON.stringify(b.snapshot());
    const first = a.advance();
    expect(first.status, first.diagnostic).toBe('waiting');
    expect(JSON.stringify(b.snapshot())).toBe(before);
    expect(b.advance()).toEqual(first);
  });
  it('rebuilds the twenty existing loadouts from raw fields alone', () => {
    for (const p of snapshots) {
      const { id, rank, level, promotion } = p.lightCone!;
      const input = {
        ...naked(p.avatarId), level: p.level, promotion: p.promotion, eidolon: p.eidolon, traces: p.traces,
        lightCone: { id, rank, level, promotion: promotion! },
        exRankIds: Object.keys(p.exRanks ?? {}).map(Number),
        relics: p.relics.map(r => ({ ...r, subAffixes: r.subAffixes.map(a => ({ ...a, step: a.step ?? 0 })) })),
      };
      const { player } = unwrap(resolveCharacter(input, 6));
      expect(player.properties, p.id).toEqual(p.properties);
      expect(unwrap(instantiateCharacter(input, 1, 6)).entity.id).toBe(p.id);
    }
  });
  it('distinguishes a missing equilibrium from a level zero equilibrium', () => {
    const dragon = naked(1407);
    expect(instantiateCharacter(dragon)).toMatchObject({ ok: false, diagnostics: [{ code: 'NEWBUD_LIMIT' }] });
    expect(instantiateCharacter(dragon, 2, 0).ok).toBe(true);
    expect(instantiateCharacter({ ...dragon, level: 80 }).ok).toBe(true);
  });
  it('refuses derived fields at both normalized and historical boundaries', () => {
    const aha = snapshots.find(p => p.avatarId === 1511)!;
    const ascension = aha.ascension!.map(s => ({ ...s, params: s.params.map(n => n + 1) }));
    expect(() => composeBuild(profileRegistry, { slot: 1, build: { ...aha, ascension } })).toThrow(/快照/);
    expect(instantiateCharacter({ ...naked(1511), ...{ ascension } }).ok).toBe(false);
  });
  it('resolves and instantiates a verified high eidolon configuration', () => {
    const input = { ...naked(1015), eidolon: 6 };
    const result = resolveCharacter(input);
    expect(result.ok).toBe(true);
    expect(supportStatus(result.diagnostics)).toBe('full');
    expect(instantiateCharacter(input).ok).toBe(true);
    expect(instantiateCharacter({ ...input, avatarId: 999999 }).diagnostics[0]?.status).toBe('unsupported');
  });
  it('binds equipment from the selected instance and recomputes upon removal', () => {
    const input = naked(1015);
    const cone = { id: 23046, rank: 3, level: 63, promotion: 5 };
    const equipped = unwrap(instantiateCharacter({ ...input, lightCone: cone }));
    const bare = unwrap(instantiateCharacter(input));
    expect(equipped.entity.stats.hp).not.toEqual(bare.entity.stats.hp);
    expect(equipped.inputKey).not.toBe(bare.inputKey);
    expect(equipped.profiles[0]!.behaviors!.length).toBeGreaterThan(bare.profiles[0]!.behaviors!.length);
    expect(unwrap(instantiateCharacter(input)).inputKey).toEqual(bare.inputKey);
  });
  it('registers a single neutral performer host only when needed and accepts Cerydra’s dedicated gift', () => {
    const actors = (ids: number[]) => unwrap(composePlayerScenario(team(...ids), stage())).profiles.filter(p => p.id === 'aha');
    expect(actors([1503, 1015, 1506])).toHaveLength(1);
    expect(actors([1415, 1015])).toHaveLength(0);
    expect(composePlayerScenario(team(1415, 1412), stage()).ok).toBe(true);
    expect(composePlayerScenario(team(1015, 1015), stage()).ok).toBe(false);
  });
});
