import { expect, it } from 'vitest';
import vectors from './property-reference.json' with { type: 'json' };
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';
import { supportStatus, type NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { preflightEquipment, relicSetId, resolveProperties } from '../../src/battle/profiles/resolve-properties.js';
import type { PlayerData } from '../../src/battle/scene-types.js';

const naked: NormalizedCharacterBuild = { key: 'probe', avatarId: 1015, level: 72, promotion: 6,
  form: 0, eidolon: 0, traces: [], exRankIds: [], relics: [] };

function resolve(input: NormalizedCharacterBuild, path = 'Rogue') {
  const result = resolveProperties(input, path);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const gear = vectors[0]!.input.relics;
const cone = { id: 23046, level: 60, promotion: 5, rank: 2 };
function member(input: NormalizedCharacterBuild, path = 'Rogue') {
  const player: PlayerData = { avatarId: input.avatarId, eidolon: 0, form: 0,
    traces: [], level: input.level, promotion: input.promotion, ...resolve(input, path), id: input.key, name: 'probe', path,
    element: 'quantum', ranks: {}, traceParameters: {}, skills: {} };
  return { input, player };
}

it.each(vectors)('matches locked DB contributions, white and aggregate for $input.avatarId', vector => {
  const { avatarId, lightCone, ...rest } = vector.input;
  const { lightConeId, superimposition, level, promotion } = lightCone;
  const stat = resolve({ ...naked, ...rest, avatarId: Number(avatarId),
    lightCone: { id: Number(lightConeId), rank: superimposition, level, promotion } }, avatarId === '1015' ? 'Rogue' : 'Memory');
  expect(stat.properties).toEqual(vector.contributions);
  expect(stat.stats).toEqual(vector.stats);
  const seed = createStatSeedFromPropertyContributions(avatarId, stat.properties);
  for (const key of ['hp', 'atk', 'def', 'spd'] as const) expect(seed.stats[key]?.white).toBe(vector.white[key]);
});

it('allows a promotion boundary, recalculates rank and removes the old light cone', () => {
  const before = resolve({ ...naked, lightCone: { ...cone, promotion: 4 } });
  const after = resolve({ ...naked, lightCone: cone });
  expect(before.stats.hp).toBeLessThan(after.stats.hp!);
  expect(resolve({ ...naked, lightCone: { ...cone, rank: 5 } }).lightCone?.params).not.toEqual(after.lightCone?.params);
  const wrong = resolve({ ...naked, lightCone: cone }, 'Memory');
  expect(wrong.properties.filter(p => p.source === 'lightCone')).toHaveLength(3);
  expect(wrong.properties.some(p => p.source === 'lightConeAbility')).toBe(false);
  expect(composeEquipment(member({ ...naked, lightCone: cone }, 'Memory').player)).toHaveLength(0);
  expect(composeEquipment(member({ ...naked, lightCone: cone }).player)).toHaveLength(1);
  expect(composeEquipment(member(naked).player)).toHaveLength(0);
  expect(resolve(naked).properties.every(p => p.source === 'avatar')).toBe(true);
  expect(resolveProperties({ ...naked, lightCone: { ...cone, level: 59 } }, 'Rogue').ok).toBe(false);
});

it('uses instance affixes and table-based tiers, including 2+2 and special TIDs', () => {
  const twoTwo = gear.map(piece => piece.type < 3 ? piece : { ...piece, tid: String(61100 + piece.type) });
  const split = member({ ...naked, relics: twoTwo }).player;
  expect(split.relicSets.map(tier => [tier.id, tier.count])).toEqual([[108, 2], [110, 2]]);
  expect(composeEquipment(split)).toHaveLength(0);
  expect(composeEquipment(member({ ...naked, relics: gear }).player).map(x => x.id)).toEqual(['set/108/4']);
  const first = gear[0]!;
  const other = { ...first, subAffixes: first.subAffixes.map(sub => sub.affixId === 7 ? { ...sub, step: 2 } : sub) };
  const one = resolve({ ...naked, relics: [first] });
  expect(resolve({ ...naked, relics: [other] }).stats.spd).toBeCloseTo(one.stats.spd! + 0.6);
  expect(resolve({ ...naked, relics: [first] })).toEqual(one);
  for (const tid of ['55001', '55002']) {
    expect(relicSetId(tid)).toBe(101);
    const special = resolveProperties({ ...naked, relics: [{ ...first, tid }] }, 'Rogue');
    expect(special.diagnostics[0]?.code).toBe('RELIC_MODE');
  }
});

it('reports only active missing effects and catches invalid rolls and slots', () => {
  const set = gear.map(piece => ({ ...piece, tid: String(61020 + piece.type) }));
  const state = (relics: NormalizedCharacterBuild['relics']) =>
    supportStatus(resolveProperties({ ...naked, relics }, 'Rogue').diagnostics);
  expect(state(set.slice(0, 3))).toBe('full');
  expect(state(set)).toBe('unsupported');
  expect(state([gear[0]!, gear[0]!])).toBe('invalid');
  expect(state([{ ...gear[0]!, type: 3 }])).toBe('invalid');
  expect(state([{ ...gear[0]!, subAffixes: [{ affixId: 1, cnt: 4, step: 10 }] }])).toBe('invalid');
  const input = { ...naked, lightCone: { ...cone, id: 20000 } };
  expect(supportStatus(resolveProperties(input, 'Rogue').diagnostics)).toBe('unsupported');
  expect(supportStatus(resolveProperties(input, 'Memory').diagnostics)).toBe('full');
});

it('preflights guaranteed shared replacement without blocking other mixed ranks', () => {
  const pair = (id: number, path: string) => [1, 2].map(rank =>
    member({ ...naked, key: 'wearer-' + rank, lightCone: { ...cone, id, rank } }, path));
  expect(preflightEquipment(pair(21056, 'Shaman')).map(d => d.key)).toEqual(['wearer-1', 'wearer-2']);
  expect(preflightEquipment(pair(21056, 'Rogue'))).toEqual([]);
  expect(preflightEquipment(pair(23042, 'Memory'))).toEqual([]);
});
