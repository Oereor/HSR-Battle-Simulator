// Static contribution order follows HSR-Database stat-synthesis.ts at 7c14aacf.
// The battle engine additionally gates light cone effects by path.
import { createStatSeedFromPropertyContributions, type PropertyContribution } from '../../stat/database-seed.js';
import { diagnostic, type NormalizedCharacterBuild, type Result, type SupportDiagnostic } from '../build-contract.js';
import { coneFactories, coneIsEligible, setFactories } from './equipment.js';
import type { LightConeData, PlayerData } from '../scene-types.js';
import tables from '../data/player-properties.json' with { type: 'json' };
import phaseSixFour from '../data/player-phase-six-four.json' with { type: 'json' };

type StaticBuild = Pick<PlayerData, 'properties' | 'stats' | 'lightCone' | 'relics' | 'relicSets'>;
type Bonuses = readonly Pick<PropertyContribution, 'propertyType' | 'value'>[];
type Index<T> = Readonly<Record<string, T>>;
interface Promotion {
  hpBase: number; hpAdd: number; attackBase: number; attackAdd: number; defenceBase: number; defenceAdd: number;
  speedBase?: number; criticalChance?: number; criticalDamage?: number;
}
interface Cone {
  path: string; skillId: number; ranks: Index<{ params: number[]; properties: Bonuses }>;
}
interface SetTier { required: number; ability: string; params: number[]; properties: Bonuses }
interface Relic {
  setId: string; slot: number; mainAffixGroup: string; subAffixGroup: string;
  rarity: number; maxLevel: number; mode: string;
}
interface Affix { propertyType: string; baseValue: number }

const data: {
  avatarPromotions: Index<Index<Promotion>>;
  lightConePromotions: Index<Index<Promotion>>;
  caps: Index<number>;
  cones: Index<Cone>;
  relics: Index<Relic>;
  relicMainAffixes: Index<Affix & { levelAdd: number }>;
  relicSubAffixes: Index<Affix & { stepNum: number; stepValue: number }>;
  sets: Index<SetTier[]>;
  traces: Index<Bonuses>;
} = tables;

const importedCones: Index<{ path: string; skillId: number; ranks: readonly (Cone['ranks'][number] & { rank: number })[] }> = phaseSixFour.cones;
const phaseSixFourCones = Object.fromEntries(Object.entries(importedCones).map(([id, cone]) => [id, {
  path: cone.path, skillId: cone.skillId, ranks: Object.fromEntries(cone.ranks.map(rank => [rank.rank, rank])),
}]));

export function relicSetId(tid: string): number | undefined {
  const relic = data.relics[tid];
  return relic?.setId === undefined ? undefined : Number(relic.setId);
}

const inRange = (value: number, min: number, max: number) =>
  Number.isSafeInteger(value) && value >= min && value <= max;
const legalLevel = (level: number, phase: number) =>
  inRange(level, data.caps[phase - 1] ?? 1, data.caps[phase] ?? 0);

export function resolveProperties(input: NormalizedCharacterBuild, path: string): Result<StaticBuild> {
  const diagnostics: SupportDiagnostic[] = [];
  const properties: PropertyContribution[] = [];
  const add = (source: string, sourceId: string, propertyType: string, value: number) =>
    properties.push({ source, sourceId, propertyType, value });
  function bonuses(source: string, sourceId: string, entries: Bonuses) {
    for (const { propertyType, value } of entries) add(source, sourceId, propertyType, value);
  }
  function base(source: string, id: string, level: number, row: Promotion) {
    const offset = level - 1;
    add(source, id, 'BaseHP', row.hpBase + row.hpAdd * offset);
    add(source, id, 'BaseAttack', row.attackBase + row.attackAdd * offset);
    add(source, id, 'BaseDefence', row.defenceBase + row.defenceAdd * offset);
  }
  const avatar = String(input.avatarId);
  const phases = data.avatarPromotions[avatar];
  const growth = phases?.[input.promotion];
  if (!phases) return { ok: false, diagnostics: [
    diagnostic(input, 'unsupported', 'UNKNOWN_AVATAR', 'avatarId', avatar, '缺少角色基础属性表'),
  ] };
  if (!growth || !legalLevel(input.level, input.promotion)) return { ok: false, diagnostics: [
    diagnostic(input, 'invalid', 'AVATAR_LEVEL', 'level', avatar, '角色等级与晋阶不匹配'),
  ] };
  base('avatar', avatar, input.level, growth);
  add('avatar', avatar, 'BaseSpeed', growth.speedBase ?? 0);
  add('avatar', avatar, 'CriticalChanceBase', growth.criticalChance ?? 0);
  add('avatar', avatar, 'CriticalDamageBase', growth.criticalDamage ?? 0);

  let lightCone: LightConeData | undefined;
  const cone = input.lightCone;
  if (cone) {
    const id = String(cone.id);
    const definition = phaseSixFourCones[id] ?? data.cones[id];
    const progression = data.lightConePromotions[id]?.[cone.promotion];
    const skill = definition?.ranks[cone.rank];
    if (!definition) {
      diagnostics.push(diagnostic(input, 'unsupported', 'UNKNOWN_CONE', 'lightCone.id', id, '缺少光锥表'));
    } else if (!progression || !legalLevel(cone.level, cone.promotion) || !skill) {
      diagnostics.push(diagnostic(input, 'invalid', 'CONE_LEVEL', skill ? 'lightCone.level' : 'lightCone.rank',
        id, '光锥等级、晋阶或叠影不匹配'));
    } else {
      lightCone = { ...cone, path: definition.path, params: [...skill.params] };
      base('lightCone', id, cone.level, progression);
      if (definition.path !== path) {
        diagnostics.push(diagnostic(input, 'full', 'CONE_INACTIVE', 'lightCone.id', id,
          '命途不符，仅保留光锥白值', '如需启用光锥被动，请更换为同命途光锥'));
      } else {
        bonuses('lightConeAbility', id, skill.properties);
        if (!coneFactories[cone.id]) diagnostics.push(diagnostic(input, 'unsupported', 'CONE_BEHAVIOR',
          'lightCone.id', id, '未实现光锥 Ability' + definition.skillId));
      }
    }
  }

  const slots = new Set<number>();
  const counts = new Map<string, number>();
  for (const [i, piece] of input.relics.entries()) {
    const { tid, level, type, mainAffixId, subAffixes } = piece;
    const relic = data.relics[tid];
    const field = 'relics[' + i + ']';
    if (!relic) {
      diagnostics.push(diagnostic(input, 'unsupported', 'UNKNOWN_RELIC', field + '.tid', tid, '缺少遗器表'));
      continue;
    }
    if (relic.mode !== 'BASIC') {
      diagnostics.push(diagnostic(input, 'unsupported', 'RELIC_MODE', field + '.tid', tid, '未验证特殊模式遗器穿戴资格'));
      continue;
    }
    if (type !== relic.slot || slots.has(type)) {
      diagnostics.push(diagnostic(input, 'invalid', 'RELIC_SLOT', field + '.type', tid, '遗器部位不符或重复'));
      continue;
    }
    slots.add(type);
    counts.set(relic.setId, (counts.get(relic.setId) ?? 0) + 1);
    if (!inRange(level, 0, relic.maxLevel)) {
      diagnostics.push(diagnostic(input, 'invalid', 'RELIC_LEVEL', field + '.level', tid, '遗器强化等级越界'));
      continue;
    }
    const main = data.relicMainAffixes[relic.mainAffixGroup + ':' + mainAffixId];
    if (!main) {
      diagnostics.push(diagnostic(input, 'invalid', 'MAIN_AFFIX', field + '.mainAffixId', tid, '主词条不属于该遗器'));
      continue;
    }
    add('relicMain', tid + ':' + mainAffixId, main.propertyType, main.baseValue + main.levelAdd * level);
    const used = new Set([main.propertyType]);
    const upgrades = Math.floor(level / 3);
    let rolls = 0;
    for (const [j, { affixId, cnt, step }] of subAffixes.entries()) {
      const sub = data.relicSubAffixes[relic.subAffixGroup + ':' + affixId];
      if (!sub || used.has(sub.propertyType) || !inRange(cnt, 1, upgrades + 1) || !inRange(step, 0, cnt * sub.stepNum)) {
        diagnostics.push(diagnostic(input, 'invalid', 'SUB_AFFIX', field + '.subAffixes[' + j + ']', tid,
          '副词条组、重复属性、强化次数或档位不合法'));
        continue;
      }
      used.add(sub.propertyType);
      rolls += cnt;
      add('relicSub', tid + ':' + affixId, sub.propertyType, sub.baseValue * cnt + sub.stepValue * step);
    }
    if (!inRange(rolls - upgrades, relic.rarity - 2, relic.rarity - 1) || subAffixes.length !== Math.min(rolls, 4)) {
      diagnostics.push(diagnostic(input, 'invalid', 'RELIC_ROLLS', field + '.subAffixes', tid,
        '副词条数量与星级或强化等级不符'));
    }
  }

  const relicSets: StaticBuild['relicSets'][number][] = [];
  for (const [id, count] of counts) {
    const tiers = [];
    for (const tier of data.sets[id] ?? []) {
      if (count < tier.required) continue;
      const key = id + '/' + tier.required;
      bonuses('relicSet', id + ':' + tier.required, tier.properties);
      if (tier.ability && !setFactories[key]) diagnostics.push(diagnostic(input, 'unsupported',
        'SET_BEHAVIOR', 'relics', key, '未实现套装效果 ' + tier.ability));
      tiers.push({ required: tier.required, ability: tier.ability, params: [...tier.params] });
    }
    if (tiers.length) relicSets.push({ id: Number(id), count, bonuses: tiers });
  }
  for (const { pointId, rawLevel } of input.traces) {
    if (rawLevel > 0) bonuses('trace', pointId, data.traces[pointId] ?? []);
  }
  if (diagnostics.some(d => d.status === 'invalid' || d.code === 'UNKNOWN_RELIC' || d.code === 'UNKNOWN_CONE' ||
      d.code === 'RELIC_MODE')) return { ok: false, diagnostics };
  const seed = createStatSeedFromPropertyContributions(avatar, properties);
  const stats = Object.fromEntries(Object.entries(seed.stats).map(([key, stat]) =>
    [key, stat.mode === 'split' ? stat.convertible : stat.effective]));
  return { ok: true, diagnostics, value: { properties, stats, relicSets, relics: structuredClone(input.relics),
    ...(lightCone ? { lightCone } : {}) } };
}

// Only 21056 necessarily overlaps at opening. Other replace groups check their actual
// holder at application, so an encounter without the conflicting effect stays legal.
export function preflightEquipment(members: readonly { input: NormalizedCharacterBuild; player: PlayerData }[]):
readonly SupportDiagnostic[] {
  const active = members.filter(({ player }) => player.lightCone?.id === 21056 && coneIsEligible(player));
  if (new Set(active.map(({ player }) => player.lightCone?.rank)).size <= 1) return [];
  return active.map(({ input }) => diagnostic(input, 'partial', 'MIXED_SUPERIMPOSITION', 'lightCone.rank', 21056,
    '开场全队击破增伤存在未验证的异叠影替换顺序', '使用相同叠影或移除冲突来源'));
}
