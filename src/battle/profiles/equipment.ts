import { memoryCones, memorySets } from './memory-equipment.js';
import { elationCones, elationSets } from './elation-equipment.js';
import { energyGain } from '../energy.js';
import { hasWeakness } from '../toughness.js';
import { breakCones, breakSets } from './break-equipment.js';
import { phaseSixCones } from './phase-six-equipment.js';
import { phaseSixFourCones } from './phase-six-four-equipment.js';
import type { LightConeData, PlayerData } from '../scene-types.js';
import type { BattleView, Effect, ProfileBehavior, Step } from '../types.js';
import { buff, duration, entity, findModifier, living, need } from './queries.js';

export interface EquipmentBehavior extends ProfileBehavior {
  readonly id: string;
  readonly opening?: readonly Step[];
}

type ConeFactory = (owner: string, cone: LightConeData) => EquipmentBehavior;
type SetFactory = (owner: string, params: readonly number[]) => EquipmentBehavior;

const conePaths: Readonly<Record<number, string>> = {
  21018: 'Shaman', 21046: 'Shaman', 23040: 'Memory', 23042: 'Memory',
  23046: 'Rogue', 23049: 'Memory', 24005: 'Memory',
};

export function coneIsEligible(data: PlayerData): boolean {
  if (!data.lightCone) return false;
  const path = data.lightCone.path ?? conePaths[data.lightCone.id];
  if (!path) throw new Error(`缺少光锥命途 ${data.lightCone.id}／${data.id}`);
  return path === data.path;
}

function params(values: readonly number[], id: string) {
  return (index: number) => need(values[index], `${id}/${index}`);
}

function idealHell(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23046';
  const read = params(cone.params, id);
  const atk = (view: BattleView, phase: 'opening' | 'skill', amount: number, stacks?: number) =>
    buff(view, owner, `ideal-${phase}`, `理想燃烧的地狱·${phase === 'opening' ? '入场' : '战技'}`, owner,
      [{ stat: 'atk', amount, operation: 'whiteRatio' }], stacks === undefined ? {} : { stacks });
  return {
    id,
    opening: [{ kind: 'compute', run: view => view.pointLimit >= read(1) ? [atk(view, 'opening', read(2))] : [] }],
    skillUse: [{ id, after: (view, use) => {
      if (use.actor !== owner || use.category !== 'skill') return [];
      const stacks = Math.min((findModifier(view, owner, 'ideal-skill', owner)?.stacks ?? 0) + 1, read(4));
      return [atk(view, 'skill', stacks * read(3), stacks)];
    } }],
  };
}

function dance(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21018';
  const read = params(cone.params, id);
  return { id, skillUse: [{ id, after: (view, use) => use.actor === owner && use.category === 'ultimate'
    ? [{ kind: 'advanceBatch', targets: living(view, 'ally').filter(ally => ally.definition.natural !== false)
      .map(({ definition }) => ({ entity: definition.id, ratio: read(0) })) }]
    : [] }] };
}

function bloom(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21046';
  const read = params(cone.params, id);
  return { id, opening: [{ kind: 'compute', run: view => {
    const allies = living(view, 'ally').filter(({ definition }) => !definition.summoner);
    return allies.filter(({ definition }) => definition.path &&
      allies.filter(ally => ally.definition.path === definition.path).length > 1)
      .map(({ definition }) => buff(view, owner, 'bloom', '芳华待灼', definition.id,
        [{ stat: 'crit_dmg', amount: read(1), aggregation: { group: id, policy: 'max' } }]));
  } }] };
}

function genius(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/108/4';
  const read = params(values, id);
  const ignore = (view: BattleView, target: string) =>
    read(0) + (hasWeakness(view, target, 'quantum') ? read(1) : 0);
  return {
    id,
    hit: ({ attack, target }, view) => attack.actor === owner ? { defenseIgnore: ignore(view, target) } : {},
    breakDamage: ({ actor, target, kind }, view) => actor === owner && kind === 'direct'
      ? { defenseIgnore: ignore(view, target) } : {},
  };
}

function arena(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/309/2';
  const read = params(values, id);
  return { id, hit: ({ attack }, view) => attack.actor === owner && ['basic', 'skill'].includes(attack.damageCategory ?? attack.category) &&
    view.stat(owner, 'crit_rate') >= read(1) ? { boosts: read(2) } : {} };
}

function priestEffect(owner: string, values: readonly number[], view: BattleView, target: string): Effect {
  const read = params(values, 'set/121/4');
  const stacks = Math.min((findModifier(view, owner, 'priest', target)?.stacks ?? 0) + 1, read(2));
  return buff(view, owner, 'priest', '重循苦旅的司铎', target, [{ stat: 'crit_dmg', amount: stacks * read(0) }],
    { stacks, lifetime: duration(view, target, read(1)) });
}

function priest(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/121/4';
  return { id, skillUse: [{ id, before: (view, use) => use.actor === owner && use.target &&
    (use.category === 'skill' || use.category === 'ultimate') && entity(view, use.target)?.definition.team === 'ally'
    ? [priestEffect(owner, values, view, use.target)] : [] }] };
}

function vonwacq(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/308/2';
  const read = params(values, id);
  return { id, opening: [{ kind: 'compute', run: view => view.stat(owner, 'spd') >= read(1)
    ? [{ kind: 'advanceBatch', targets: [{ entity: owner, ratio: read(2) }] }] : [] }] };
}

function lushaka(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/317/2';
  const read = params(values, id);
  return { id, opening: [{ kind: 'compute', run: view => {
    const first = living(view, 'ally').find(({ definition }) => !definition.summoner && definition.slot === 1);
    return first && first.definition.id !== owner ? [buff(view, owner, 'lushaka', '沉陆海域露莎卡', first.definition.id,
      [{ stat: 'atk', amount: read(1), operation: 'whiteRatio' }])] : [];
  } }] };
}

function reduced(view: BattleView, target: string, stat: 'def' | 'spd') {
  return view.modifiers.some(m => m.holder === target &&
    m.resolved?.some(term => term.target.entity === target && term.target.stat === stat && term.value < 0));
}

function boundless(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21044';
  return { id, hit: ({ attack, target }, view) => attack.actor === owner &&
    (reduced(view, target, 'spd') || reduced(view, target, 'def'))
    ? { critDamage: params(cone.params, id)(1) } : {} };
}

function tutorial(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/22000';
  return { id, afterAttack: (view, attack, targets) =>
    attack.actor === owner && targets.some(target => reduced(view, target, 'def'))
      ? energyGain(view, { origin: 'equipment', affected: owner, source: owner,
        amount: params(cone.params, id)(1), scaling: 'base' }) : [] };
}

function exchange(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21021';
  const read = params(cone.params, id);
  return { id, onNaturalStart: () => [{
    kind: 'choose', input: 'random', label: '等价交换',
    options: view => living(view, 'ally').flatMap(({ definition: d, energy }) =>
      d.id !== owner && !d.summoner && d.energyMax && energy < d.energyMax * read(0)
        ? [{ id: d.id, label: d.name }] : []),
    onEmpty: () => [],
    select: (affected, view) => energyGain(view, { origin: 'equipment', affected, source: owner,
      amount: read(1), scaling: 'base' }),
  }] };
}

function eagle(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/110/4';
  return { id, skillUse: [{ id, after: (_, use) => use.actor === owner && use.category === 'ultimate'
    ? [{ kind: 'advanceBatch', targets: [{ entity: owner, ratio: params(values, id)(0) }] }] : [] }] };
}

function izumo(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/314/2';
  return { id, opening: [{ kind: 'compute', run(view) {
    const path = entity(view, owner)?.definition.path;
    return path && living(view, 'ally').some(({ definition: d }) => d.id !== owner && !d.summoner && d.path === path)
      ? [buff(view, owner, id, '出云显世与高天神国', owner, [{ stat: 'crit_rate', amount: params(values, id)(1) }])] : [];
  } }] };
}

export const coneFactories: Readonly<Record<number, ConeFactory>> = {
  ...elationCones, ...breakCones, ...phaseSixCones, ...phaseSixFourCones, 21021: exchange, 21044: boundless, 22000: tutorial,
  21018: dance, 21046: bloom, 23046: idealHell, ...memoryCones,
};
export const setFactories: Readonly<Record<string, SetFactory>> = {
  ...elationSets, ...breakSets, '110/4': eagle, '314/2': izumo, '108/4': genius, '121/4': priest, '308/2': vonwacq,
  '309/2': arena, '317/2': lushaka, ...memorySets,
};

export function composeEquipment(data: PlayerData): readonly EquipmentBehavior[] {
  const active: EquipmentBehavior[] = [];
  const cone = data.lightCone;
  if (cone && coneIsEligible(data)) {
    const factory = coneFactories[cone.id];
    if (!factory) throw new Error(`尚未支持光锥效果 ${cone.id}／${data.id}`);
    active.push(factory(data.id, cone));
  }
  for (const set of data.relicSets) {
    for (const bonus of set.bonuses) {
      if (set.count < bonus.required || bonus.ability === '') continue;
      const factory = setFactories[`${set.id}/${bonus.required}`];
      if (!factory) throw new Error(`尚未支持遗器效果 ${set.id}/${bonus.required}／${data.id}`);
      active.push(factory(data.id, bonus.params));
    }
  }
  return active;
}
