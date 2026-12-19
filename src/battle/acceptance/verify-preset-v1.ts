import elation from '../data/elation-moc.json' with { type: 'json' };
import wave from '../data/wave-one.json' with { type: 'json' };
import memory from '../data/remembrance-moc.json' with { type: 'json' };
import acheron from '../data/acheron-moc.json' with { type: 'json' };
import acheronPoints from '../data/acheron-skill-points.json' with { type: 'json' };
import breakTeam from '../data/break-moc.json' with { type: 'json' };
import breakPoints from '../data/break-skill-points.json' with { type: 'json' };
import low from '../data/castorice-75.json' with { type: 'json' };
import variants from '../data/progression.json' with { type: 'json' };
import wavePoints from '../data/archer-skill-points.json' with { type: 'json' };
import memoryPoints from '../data/remembrance-skill-points.json' with { type: 'json' };
import { createStatSeedFromPropertyContributions } from '../../stat/database-seed.js';
import type { PlayerData, ServantData } from '../scene-types.js';
import { coneIsEligible } from '../profiles/equipment.js';

// Only generated records supply coefficients. Keep the catalogue independent of
// mutable imports used by callers, and never return references to its records.
type TrustedBuild = PlayerData & { readonly minimumSkillEidolon?: number };
const originals = structuredClone([...wave.players, ...memory.players, ...breakTeam.players, ...acheron.players, ...elation.players]) as TrustedBuild[];
const servants = structuredClone(Object.entries(memory.servants).map(([id, data]) => ({
  avatarId: originals.find(p => p.id === id)!.avatarId, data: data as ServantData,
})));
servants.push({ avatarId: originals.find(p => p.id === 'hyacine')!.avatarId, data: structuredClone(wave.servant) as ServantData });
const points: Record<number, string[]> = structuredClone({ ...wavePoints, ...memoryPoints, ...breakPoints, ...acheronPoints, ...elation.skillPoints });
const owner = originals.find(p => p.avatarId === variants.avatarId)!;
const dragon = originals.find(p => p.id === 'castorice')!;
const catalogue = structuredClone([...originals,
  { ...dragon, ...low.player }, { ...owner, ...variants.lower },
  { ...owner, skills: { ...owner.skills, ...variants.skills }, traces: variants.traces },
]) as TrustedBuild[];
servants.push({ avatarId: dragon.avatarId, data: structuredClone({ ...memory.servants.castorice, ...low.servant }) as ServantData });

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  return Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([key, value]) =>
    Object.hasOwn(b, key) && equal(value, (b as Record<string, unknown>)[key]));
}

// Version 1 compatibility adapter for historical scene packages only.
export function verifyPresetV1(input: PlayerData, servant?: ServantData): PlayerData {
  function stale(field: string): never {
    throw new Error(`养成快照不一致或未生成 ${input.id}/${field}，请使用锁定配置重新生成`);
  }
  const base = catalogue.find(p => p.avatarId === input.avatarId && p.form === input.form && equal(p.exRanks, input.exRanks) &&
    input.eidolon >= (p.minimumSkillEidolon ?? 0) &&
    p.level === input.level && p.promotion === input.promotion && p.path === input.path &&
    equal(p.ascension, input.ascension) && p.element === input.element && p.energyMax === input.energyMax && equal(p.skills, input.skills) &&
    points[p.avatarId]?.every(id => equal(p.traces.find(t => t.pointId === id), input.traces.find(t => t.pointId === id))));
  if (!base) return stale('avatar/skills');
  const ranks = Object.fromEntries(Object.entries(base.ranks).slice(0, input.eidolon));
  if (Object.keys(ranks).length !== input.eidolon || !equal(input.ranks, ranks)) stale('ranks');
  if (servant && !servants.some(s => s.avatarId === input.avatarId &&
    s.data.level === input.level && equal(s.data, servant))) stale('servant');
  const expected = base.properties.filter(p => p.source === 'avatar');
  if (input.lightCone) {
    const cone = catalogue.find(p => equal(p.lightCone, input.lightCone));
    if (!cone) return stale('lightCone');
    expected.push(...cone.properties.filter(p => p.source === 'lightCone' ||
      (p.source === 'lightConeAbility' && coneIsEligible(input))));
  }
  for (const relic of input.relics) {
    const donor = originals.find(p => p.relics.some(item => equal(item, relic)));
    if (!donor) return stale('relics/' + relic.type);
    expected.push(...donor.properties.filter(p => (p.source === 'relicMain' || p.source === 'relicSub') &&
      p.sourceId.startsWith(relic.tid + ':')));
  }
  const sets = input.relicSets.filter(s => s.count > 0);
  if (new Set(sets.map(s => s.id)).size !== sets.length) stale('relicSets');
  for (const set of sets) {
    const donor = originals.find(p => p.relicSets.some(s => s.id === set.id));
    if (!donor) return stale('relicSets/' + set.id);
    const active = (bonus: { required: number }) => bonus.required <= set.count;
    const bonuses = donor.relicSets.find(s => s.id === set.id)!.bonuses.filter(active);
    if (!equal(bonuses, set.bonuses.filter(active))) stale('bonuses/' + set.id);
    expected.push(...donor.properties.filter(p => p.source === 'relicSet' &&
      bonuses.some(b => p.sourceId === set.id + ':' + b.required)));
  }
  if (new Set(input.traces.map(t => t.pointId)).size !== input.traces.length) stale('traces');
  for (const trace of input.traces) {
    if (!base.traces.some(t => equal(t, trace)) ||
        !equal(input.traceParameters[trace.pointId], base.traceParameters[trace.pointId])) stale('traces/' + trace.pointId);
  }
  expected.push(...base.properties.filter(p => p.source === 'trace' && input.traces.some(t => t.pointId === p.sourceId)));
  // A transferred cone may be appended after relics. Compare as a multiset,
  // then use generator order for stable floating-point accumulation.
  const remaining = [...input.properties];
  for (const item of expected) {
    const index = remaining.findIndex(p => p.source === item.source && p.sourceId === item.sourceId && equal(p, item));
    if (index < 0) stale('properties/' + item.source + '/' + item.sourceId);
    remaining.splice(index, 1);
  }
  if (remaining.length) stale('properties');
  const seed = createStatSeedFromPropertyContributions(input.id, expected);
  const stats = Object.fromEntries(Object.entries(seed.stats).map(([key, value]) => [key, value.mode === 'split' ? value.convertible : value.effective]));
  const white = Object.fromEntries(Object.entries(seed.stats).filter(([, value]) => value.white !== undefined)
    .map(([key, value]) => [key, value.white]));
  return structuredClone({ ...input, properties: expected, stats, white });
}
