import { compileRules } from '../../dsl/rules.js';
import declaration from '../rules/poems.json' with { type: 'json' };
import type { BattleView, EntityState } from '../../types.js';

// Dedicated gifts stay on the character. Servants read the owner's gift, so
// replacing a servant cannot transfer a gift to a different summoner.
export const lifePoem = 'cyrene/castorice-poem';
export const nightPoem = 'cyrene/evernight-poem';
export const skyPoem = 'cyrene/sky-poem';
export const meritPoem = 'cyrene/cerydra-poem';
export const realmPoem = 'cyrene/phainon-poem';
export const earthPoem = 'cyrene/earth-poem';
export const icaHealing = 'ica-healing';

type Fields = {
  [skyPoem]: ['extraHealRatio'],
  [lifePoem]: ['capRatio', 'multiplierPerPercent', 'sparseMultiplierPerPercent', 'sparseThreshold'],
  [nightPoem]: ['servantDamage', 'memoria', 'critDamageRatio'],
  [meritPoem]: ['critDamage', 'raidCharge'],
  [earthPoem]: ['damageBonus', 'shieldDamage', 'shieldMultiplier'],
  [realmPoem]: ['damageBonus', 'healthCost', 'hits', 'multiplier', 'kindlingNeeded', 'critPerKindling', 'critCap', 'kindling', 'scourge'],
};

export type PoemValues<K extends keyof Fields> = Record<(Fields)[K][number], number>;

export function poemValues<K extends keyof Fields>(view: BattleView, holder: string, key: K, source?: string) {
  return shared.run<PoemValues<K> | undefined>('poemValues', view, holder, key, source);
}

export function skyBeneficiary(member: EntityState | undefined): boolean {
  return shared.run('skyBeneficiary', member);
}

const shared = compileRules(declaration);
