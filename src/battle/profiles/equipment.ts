import { memoryCones, memorySets } from './memory-equipment.js';
import { elationCones, elationSets } from './elation-equipment.js';
import acheron from './rules/acheron-equipment.json' with { type: 'json' };
import { compileEquipment } from './compile-equipment.js';
import archer from './rules/archer-equipment.json' with { type: 'json' };
import { breakCones, breakSets } from './break-equipment.js';
import { phaseSixCones } from './phase-six-equipment.js';
import { phaseSixFourCones } from './phase-six-four-equipment.js';
import type { LightConeData, PlayerData } from '../scene-types.js';
import type { ProfileBehavior, Step } from '../types.js';

export interface EquipmentBehavior extends ProfileBehavior {
  readonly id: string;
  readonly observeTargets?: boolean;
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

const archerEquipment = compileEquipment(archer);
const acheronEquipment = compileEquipment(acheron);

export const coneFactories: Readonly<Record<number, ConeFactory>> = {
  ...elationCones, ...breakCones, ...phaseSixCones, ...phaseSixFourCones, ...acheronEquipment.cones,
  ...archerEquipment.cones, ...memoryCones,
};
export const setFactories: Readonly<Record<string, SetFactory>> = {
  ...elationSets, ...breakSets, ...acheronEquipment.sets, ...archerEquipment.sets, ...memorySets,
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
