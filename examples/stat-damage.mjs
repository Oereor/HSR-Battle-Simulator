import { calculateDamage, createStatSeedFromPropertyContributions, evaluateStats } from 'hsr-battle-simulator';

/** @type {import('hsr-battle-simulator').PropertyContribution[]} */
const attackerProperties = [
  { propertyType: 'BaseAttack', value: 1000, source: 'avatar', sourceId: 'attacker' },
  { propertyType: 'AttackAddedRatio', value: 0.5, source: 'relicMain', sourceId: 'body' },
  { propertyType: 'AttackDelta', value: 100, source: 'relicSub', sourceId: 'feet' },
  { propertyType: 'CriticalChanceBase', value: 0.75, source: 'relicSub', sourceId: 'rope' },
  { propertyType: 'CriticalDamageBase', value: 0.5, source: 'avatar', sourceId: 'attacker' },
  { propertyType: 'QuantumAddedRatio', value: 0.2, source: 'relicMain', sourceId: 'sphere' },
];

// Keep the original defense and resistance terms accessible to the hit resolver.
const defenseFlat = { value: 100, name: '固定防御' };
const defenseBoost = { value: 0.2, name: '百分比防御' };
const resistance = {
  base: 0.2,
  boosts: [{ value: 0.1, name: '抗性提高' }],
  reductions: [{ value: 0.05, name: '抗性降低' }],
  penetrations: [{ value: 0.15, name: '本次抗性穿透' }],
};
const target = createStatSeedFromPropertyContributions('target', [
  { propertyType: 'BaseDefence', value: 1000, source: 'avatar', sourceId: 'target' },
  { propertyType: 'DefenceAddedRatio', value: defenseBoost.value, source: 'relicMain', sourceId: 'body' },
  { propertyType: 'DefenceDelta', value: defenseFlat.value, source: 'relicSub', sourceId: 'feet' },
]);
const frame = evaluateStats([
  createStatSeedFromPropertyContributions('attacker', attackerProperties),
  target,
], [{
  id: 'team-attack',
  source: { entity: 'ally', effectId: 'attack-up', instanceId: 'attack-up:1' },
  target: { entity: 'attacker', stat: 'atk' },
  layer: 'convertible',
  operation: 'whiteRatio',
  value: 0.2,
}]);

/** @param {import('hsr-battle-simulator').StatKey} stat */
function attackerStat(stat) {
  return frame.read({ entity: 'attacker', stat, view: 'effective' });
}

/**
 * @param {'skill' | 'ultimate'} attackCategory
 * @param {'unbroken' | 'broken'} toughness
 */
function resolveHit(attackCategory, toughness) {
  const boosts = [{ value: attackerStat('quantum_dmg'), name: '量子增伤' }];
  const critRate = attackerStat('crit_rate');
  if (attackCategory === 'skill' && critRate >= 0.7) {
    boosts.push({ value: 0.2, name: '繁星竞技场' });
  }

  const whiteAttack = frame.read({ entity: 'attacker', stat: 'atk', view: 'white' });
  const hitAttack = attackerStat('atk') + (toughness === 'broken' ? whiteAttack * 0.4 : 0);

  /** @type {import('hsr-battle-simulator').DamageRequest} */
  const request = {
    kind: 'skill',
    base: { mode: 'components', components: [{ name: '本次有效 ATK', referenceValue: hitAttack, baseMultiplier: 2 }] },
    critical: { mode: 'normal', didCrit: true, critDamage: attackerStat('crit_dmg'), critRate },
    boosts,
    effectiveWeaken: 0,
    attackerLevel: 80,
    defense: {
      base: frame.read({ entity: 'target', stat: 'def', view: 'white' }),
      flat: [defenseFlat],
      boosts: [defenseBoost],
      ignores: [{ value: 0.3, name: '本次无视防御' }],
    },
    resistance,
    toughness,
  };
  const result = calculateDamage(request);
  return { attackCategory, toughness, request, result };
}

console.log(JSON.stringify({
  panelAttack: attackerStat('atk'),
  panelDefense: frame.read({ entity: 'target', stat: 'def', view: 'effective' }),
  hits: [resolveHit('skill', 'unbroken'), resolveHit('ultimate', 'unbroken'), resolveHit('skill', 'broken')],
}, null, 2));
