import type { BattleView, EntityState } from '../../types.js';

// Dedicated gifts stay on the character. Servants read the owner's gift, so
// replacing a servant cannot transfer a gift to a different summoner.
export const lifePoem = 'cyrene/castorice-poem';
export const nightPoem = 'cyrene/evernight-poem';
export const skyPoem = 'cyrene/sky-poem';
export const meritPoem = 'cyrene/cerydra-poem';
export const realmPoem = 'cyrene/phainon-poem';
export const icaHealing = 'ica-healing';

const fields = {
  [lifePoem]: ['capRatio', 'multiplierPerPercent', 'sparseMultiplierPerPercent', 'sparseThreshold'],
  [nightPoem]: ['servantDamage', 'memoria', 'critDamageRatio'],
  [meritPoem]: ['critDamage', 'raidCharge'],
  [realmPoem]: ['damageBonus', 'healthCost', 'hits', 'multiplier', 'kindlingNeeded', 'critPerKindling', 'critCap', 'kindling', 'scourge'],
} as const;

export type PoemValues<K extends keyof typeof fields> = Record<(typeof fields)[K][number], number>;

export function poemValues<K extends keyof typeof fields>(view: BattleView, holder: string, key: K) {
  const gift = view.modifiers.find(m => m.key === key && m.holder === holder);
  if (!gift) return undefined;
  for (const field of fields[key]) {
    if (!Number.isFinite(gift.values?.[field])) throw new Error(`诗歌参数缺失或无效 ${key}/${field}`);
  }
  return gift.values as PoemValues<K>;
}

export function skyBeneficiary(member: EntityState | undefined): boolean {
  return !!member && member.hp > 0 && !member.departed && member.definition.team === 'ally' &&
    !member.definition.summoner && member.definition.avatarId === 1409;
}
