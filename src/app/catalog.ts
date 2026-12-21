import data from './catalog.generated.json' with { type: 'json' };
import type { InspectionEffect, InspectionValue } from '../battle/inspection.js';
import type { BattleSnapshot, EntityState } from '../battle/types.js';
import { formatBattlePercent } from '../battle/presentation.js';
import { elementNames, statNames } from './messages.js';
import { effectMessages as m, partialDescriptions } from './catalogMessages.js';

type Modifier = BattleSnapshot['modifiers'][number];
type Profile = { name: string; gameId: number; skills: Record<string, { name: string; id: number }> };
const profiles: Readonly<Record<string, Profile>> = data.profiles;
const profilesByGameId = new Map(Object.entries(profiles).map(([key, row]) => [row.gameId, key]));
const statuses: Readonly<Record<string, (typeof data.statuses)[keyof typeof data.statuses]>> = data.statuses;
const equipment: Readonly<Record<string, string>> = data.equipment;
const commandKeys: Readonly<Record<string, Record<string, string>>> = {
  'aeon-aha': { 'envoy-attack': 'skill' },
  sprout: { bite: '503201001', heal: '503201002' },
  sam: { Skill01Pre: '302403001', Skill01: '302403001', Skill02: '302403002', Skill03: '302403003',
    Skill04: '302403004', Skill05: '302403005', Skill06: '302403006' },
  evey: { 'servant-normal': '1141301', 'servant-skill': '1141307' },
  netherwing: { basic: '1140701', skill: '1140702', continue: '1140702' },
  ica: { skill: '1140901' },
  demiurge: { basic: '1141501', skill: '1141502', story: '1141501' },
  mimi: { 'servant-basic': '1800701', 'servant-skill': '1800707' },
};

function profile({ definition: unit }: EntityState) {
  const row = Object.hasOwn(profiles, unit.profile) ? profiles[unit.profile] : undefined;
  if (unit.avatarId === undefined || row?.gameId === unit.avatarId) return row;
  const alias = profilesByGameId.get(unit.avatarId);
  return alias === undefined ? undefined : profiles[alias];
}

export function entityName(entity: EntityState): string {
  return profile(entity)?.name ?? entity.definition.name;
}

function skillEntry(entity: EntityState, skillId: string, monsterId?: number) {
  const staticKey = monsterId === undefined ? undefined : profilesByGameId.get(monsterId);
  const key = commandKeys[staticKey ?? entity.definition.profile]?.[skillId] ?? skillId;
  const skills = (staticKey ? profiles[staticKey] : profile(entity))?.skills;
  return skills && Object.hasOwn(skills, key) ? skills[key] : undefined;
}

export function skillGameId(entity: EntityState, skillId: string): number | undefined {
  return skillEntry(entity, skillId)?.id;
}

export function skillName(entity: EntityState, skillId: string, fallback: string, monsterId?: number): string {
  return skillEntry(entity, skillId, monsterId)?.name ?? fallback;
}

export function equipmentName(id: string): string | undefined {
  return Object.hasOwn(equipment, id) ? equipment[id] : undefined;
}

const skillNames = new Map(Object.values(profiles).flatMap(row =>
  Object.values(row.skills).map(skill => [skill.id, skill.name] as const)));

export function skillTitle(id: number) {
  return skillNames.get(id);
}

const decimal = (places: number, percent: boolean) => new Intl.NumberFormat('zh-CN', {
  style: percent ? 'percent' : 'decimal', minimumFractionDigits: places, maximumFractionDigits: places,
  roundingMode: 'trunc', signDisplay: 'negative',
});
const integers = [decimal(0, false), decimal(1, false), decimal(2, false)];
const ratios = [decimal(0, true), decimal(1, true), decimal(2, true)];

/** Plain text only. Reject unsupported markup, tokens and missing arguments as a unit. */
export function renderTemplate(template: string, params: readonly (number | undefined)[], caster?: string): string | undefined {
  const plain = template.replace(/<color=#[a-f0-9]{6,8}>|<\/color>|<\/?unbreak>/gi, '').replaceAll('\\n', '\n');
  const text = plain.replace(/#(\d+)\[(i|f[12])\](%?)/g, (token, index: string, format: string, unit: string) => {
    const value = params[Number(index) - 1];
    if (value === undefined || !Number.isFinite(value)) return token;
    const places = format === 'i' ? 0 : Number(format.slice(1));
    return (unit ? ratios : integers)[places]!.format(value);
  });
  if (/[<>#{}]/.test(text) || /%[a-zA-Z]/.test(text.replaceAll('%CasterName', ''))) return;
  if (text.includes('%CasterName')) return caster ? text.replaceAll('%CasterName', () => caster) : undefined;
  return text;
}

function argument(source: string, effect: InspectionEffect, modifier?: Modifier) {
  const [operation, key] = source.split(':');
  if (operation === 'parameter' && key) return effect.parameters?.[key];
  if (operation === 'stored' && key) return modifier?.values?.[key];
  if (operation === 'ignoreWeakness') return modifier?.ignoreWeakness;
  if (operation === 'reduction') return modifier?.damageTaken?.reductions;
  if (operation === 'resistanceReduction') return modifier?.damageTaken?.resistanceReduction;
  if (operation === 'hpRecoveryBlockedRatio') return modifier?.hpRecoveryBlockedRatio;
  if (operation === 'vulnerability') return modifier?.damageTaken?.vulnerabilities ??
    effect.values?.find(term => term.label === m.vulnerability)?.value;
  const terms = effect.values?.filter(term => term.label === (key ?? source) &&
    (term.whiteRatio !== undefined) === (key !== undefined));
  if (terms?.length !== 1) return;
  const term = terms[0]!;
  if (operation === 'loss') return term.value <= 0 ? -term.value : undefined;
  if (operation === 'down') return term.whiteRatio !== undefined && term.whiteRatio <= 0 ? -term.whiteRatio : undefined;
  return key ? term.whiteRatio : term.value;
}

function contribution(term: InspectionValue): string {
  const label = statNames[term.label] ?? term.label;
  const delta = term.whiteRatio ?? term.value;
  const value = term.whiteRatio !== undefined || term.format === 'percent'
    ? formatBattlePercent(Math.abs(delta)) : integers[1]!.format(Math.abs(delta));
  if (delta === 0) return m.unchanged(label);
  if (m.alreadyQualified(label)) return m.value(label, value);
  return delta < 0 ? m.decrease(label, value) : m.increase(label, value);
}

function fallback(key: string, effect: InspectionEffect, snapshot: BattleSnapshot, modifier?: Modifier) {
  if (key === 'illusion/recipient') {
    const [base, extra] = effect.values ?? [];
    if (base && extra) return m.conditional(formatBattlePercent(base.value), formatBattlePercent(extra.value));
  }
  if (key === 'evernight-shared-crit' && effect.values?.length === 2) {
    const [direct, converted] = effect.values;
    if (direct && converted) return m.sharedCrit(formatBattlePercent(direct.value), formatBattlePercent(converted.value));
  }
  const clauses: string[] = [];
  const source = snapshot.entities.find(entity => entity.definition.id === effect.source);
  if (key === 'MEquip_23025_Sub') clauses.push(m.target(source ? entityName(source) : m.source));
  if (modifier?.implant) clauses.push(m.implant(elementNames[modifier.implant]));
  if (key === 'sprout-feedback' && modifier?.values?.damageBoost !== undefined)
    clauses.push(m.increase(m.boost, formatBattlePercent(modifier.values.damageBoost)));
  if (effect.description) clauses.push(effect.description);
  else if (Object.hasOwn(partialDescriptions, key)) clauses.push(partialDescriptions[key]!);
  clauses.push(...(effect.values ?? []).map(contribution));
  if (modifier?.damageTaken) {
    const { element, attackerTeam } = modifier.damageTaken;
    if (element || attackerTeam)
      clauses.push(m.scoped(element ? m.element(elementNames[element]) : '', attackerTeam ? m.teams[attackerTeam] : ''));
  }
  return clauses.join('') || m.unknown;
}

export function describeEffect(effect: InspectionEffect, snapshot: BattleSnapshot, subject: string,
  enemyMonster?: (occurrence: string | undefined) => number | undefined) {
  const modifier = snapshot.modifiers.find(entry => entry.id === effect.id);
  let key = effect.key ?? modifier?.key;
  if (!key && effect.parent) {
    const parent = snapshot.modifiers.find(entry => entry.id === effect.parent && entry.source === effect.source);
    if (parent) key = parent.key + '/recipient';
  }
  const effectKey = key;
  if (key === 'natural-enemy' && snapshot.entities.find(e => e.definition.id === subject)?.definition.summoner)
    key += '/servant';
  const caster = snapshot.entities.find(entity => entity.definition.id === effect.source);
  if (key === 'wrath-aura' && modifier?.values?.ultimateBoost === 0)
    key += effect.holder === effect.source ? '/self' : '/ally';
  if ((key === 'enemy-charge' || key === 'chargingAction') && caster) {
    const monsterId = enemyMonster?.(caster.definition.enemyOccurrence);
    const staticKey = monsterId === undefined ? undefined : profilesByGameId.get(monsterId);
    key += '/' + (staticKey ?? caster.definition.profile);
  }
  const row = key && Object.hasOwn(statuses, key) ? statuses[key] : undefined;
  const scoped = modifier?.damageTaken?.element || modifier?.damageTaken?.attackerTeam;
  const rendered = row && !scoped && renderTemplate(row.template, row.sources.map(source =>
    argument(source, effect, modifier)), caster ? entityName(caster) : undefined);
  // Enhanced Firefly's extra break buff has no slot in the official ultimate template.
  const additional = key === 'complete-combustion'
    ? effect.values?.filter(term => term.label === 'break_dmg').map(contribution).join('') ?? ''
    : key === 'MEquip_23025_Sub' ? m.immediateBreakOnly : '';
  return {
    effectKey, officialTemplate: Boolean(rendered),
    name: row?.name ?? effect.name,
    description: rendered ? rendered + additional : fallback(key ?? '', effect, snapshot, modifier),
    ...(row ? { statusId: row.id, iconPath: row.iconPath } : {}),
  };
}

// Condensed combat-only descriptions for the checked-in character skill IDs.
const summaries: Record<number, string> = {
  130807: '每波获得 1 层四相断我，对敌方全体造成雷属性伤害并无视弱点削韧。',
  150707: '嘲讽敌方全体 1 回合，自身受到的伤害降低 90%，持续 2 回合。',
  122207: '立即召唤浮元，使敌方全体陷入醇醉，持续 2 回合。',
  101507: '对敌方全体造成量子伤害，获得 1 点充能。',
  1130607: '恢复 3 个战技点，花火恢复 20 点能量。',
  141207: '对军功持有者自动施放一次战技，不消耗战技点。',
  140907: '回复全队生命，生命上限提高 20%，持续 2 回合。',
  140707: '进入冥茫，场景攻击召唤死龙并消耗队友生命。',
  141307: '提高全队忆灵暴击伤害，获得 1 点忆质。',
  141507: '进战时展开战技结界。特殊领域仅可存在一个。',
  1131007: '每波植入火弱点 2 回合，攻击全体并造成 20 点基础削韧。',
  132107: '展开战技结界，将开战削韧转化为超击破伤害。领域互斥。',
  122507: '行动提前 40%，逐个判定敌方减防，持续 2 回合。',
  800607: '全队击破特攻提高 30%，持续 2 回合。',
};

export function openingText(actor: string) {
  const profile = profiles[actor];
  const skill = profile?.skills.technique;
  return { name: profile?.name ?? actor, skill: skill?.name, id: skill?.id, summary: skill && summaries[skill.id] };
}
