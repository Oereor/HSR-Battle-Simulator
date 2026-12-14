import { selectCriticalMultiplier } from './critical.js';
import type { Adjustment, BaseDamage, BaseDamageResult, DamageRequest, DamageResult } from './types.js';
import { assertDamageRequest, assertLevel, DamageError } from './validation.js';

export function finite(value: number, path: string): number {
  if (!Number.isFinite(value)) throw new DamageError(path, 'calculation produced a non-finite number');
  return value;
}

function sum(terms: readonly Adjustment[] = [], path: string): number {
  return finite(terms.reduce((total, term) => total + term.value, 0), path);
}

function copyTerms(terms: readonly Adjustment[] = []): Adjustment[] {
  return terms.map(term => ({ ...term }));
}

export function additiveMultiplier(terms: readonly Adjustment[] = [], path: string) {
  const total = sum(terms, path);
  return { terms: copyTerms(terms), sum: total, multiplier: finite(1 + total, path) };
}

export function originalMultiplier(terms: readonly Adjustment[] = []): DamageResult['original'] {
  return {
    terms: copyTerms(terms),
    multiplier: finite(terms.reduce((product, term) => product * term.value, 1), 'result.original.multiplier'),
  };
}

function calculateBase(base: BaseDamage): BaseDamageResult {
  if (base.mode === 'evaluated') {
    return { mode: base.mode, damage: base.value, ...(base.name === undefined ? {} : { name: base.name }) };
  }

  const components = base.components.map((component, index) => {
    const path = `result.base.components[${index}]`;
    const multiplierBonuses = copyTerms(component.multiplierBonuses);
    const multiplierBonusTotal = sum(multiplierBonuses, `${path}.multiplierBonusTotal`);
    const multiplier = finite(component.baseMultiplier + multiplierBonusTotal, `${path}.multiplier`);
    const damage = finite(component.referenceValue * multiplier, `${path}.damage`);
    return { ...component, multiplierBonuses, multiplierBonusTotal, multiplier, damage };
  });
  const componentTotal = finite(components.reduce((total, component) => total + component.damage, 0), 'result.base.componentTotal');
  const flat = copyTerms(base.flat);
  const flatTotal = sum(flat, 'result.base.flatTotal');
  const damage = finite(componentTotal + flatTotal, 'result.base.damage');
  if (damage < 0) throw new DamageError('result.base.damage', 'fixed adjustments produced negative base damage');
  return { mode: base.mode, components, flat, componentTotal, flatTotal, damage };
}

export function calculateDefense(input: DamageRequest['defense'], attackerLevel: number): DamageResult['defense'] {
  const flat = sum(input.flat, 'result.defense.flat');
  const boost = sum(input.boosts, 'result.defense.boost');
  const reduction = sum(input.reductions, 'result.defense.reduction');
  const ignore = sum(input.ignores, 'result.defense.ignore');
  const percentFactor = finite(1 + boost - reduction - ignore, 'result.defense.percentFactor');
  const raw = finite(input.base * percentFactor + flat, 'result.defense.raw');
  const effective = Math.max(0, raw);
  const levelTerm = finite(200 + 10 * attackerLevel, 'result.defense.levelTerm');
  const denominator = finite(effective + levelTerm, 'result.defense.denominator');
  return { attackerLevel, levelTerm, base: input.base, flat, boost, reduction, ignore, percentFactor, raw, effective, multiplier: levelTerm / denominator };
}

export function calculateResistance(input: DamageRequest['resistance']): DamageResult['resistance'] {
  const boost = sum(input.boosts, 'result.resistance.boost');
  const reduction = sum(input.reductions, 'result.resistance.reduction');
  const penetration = sum(input.penetrations, 'result.resistance.penetration');
  const raw = finite(input.base + boost - reduction - penetration, 'result.resistance.raw');
  const effective = Math.min(0.9, Math.max(-1, raw));
  return { base: input.base, boost, reduction, penetration, raw, effective, multiplier: 1 - effective };
}

export function calculateMitigation(terms: readonly Adjustment[] = [], toughness: DamageRequest['toughness']): DamageResult['mitigation'] {
  const reductionMultiplier = terms.reduce((product, term) => product * (1 - term.value), 1);
  const toughnessMultiplier = toughness === 'unbroken' ? 0.9 : 1;
  const raw = reductionMultiplier * toughnessMultiplier;
  return {
    terms: copyTerms(terms), reductionMultiplier, toughness, toughnessMultiplier, raw,
    floorApplied: raw < 0.01, multiplier: Math.max(0.01, raw),
  };
}

export function ordinaryEnemyBaseDefense(level: number): number {
  assertLevel(level, 'enemyLevel');
  return 200 + 10 * Math.min(level, 100);
}

export function calculateDamage(request: DamageRequest): DamageResult {
  assertDamageRequest(request);
  const base = calculateBase(request.base);
  const original = originalMultiplier(request.original);
  const critical = calculateCritical(request.kind, request.critical);
  const boost = additiveMultiplier(request.boosts, 'result.boost');
  const weaken = { effective: request.effectiveWeaken, multiplier: 1 - request.effectiveWeaken };
  const defense = calculateDefense(request.defense, request.attackerLevel);
  const resistance = calculateResistance(request.resistance);
  const vulnerability = additiveMultiplier(request.vulnerabilities, 'result.vulnerability');
  const mitigation = calculateMitigation(request.reductions, request.toughness);
  const damage = [original, critical, boost, weaken, defense, resistance, vulnerability, mitigation]
    .reduce((total, zone) => finite(total * zone.multiplier, 'result.damage'), base.damage);
  return { kind: request.kind, base, original, critical, boost, weaken, defense, resistance, vulnerability, mitigation, damage };
}

export function calculateCritical(kind: DamageRequest['kind'], rule: DamageRequest['critical']) {
  const rate = rule.mode === 'disabled' ? undefined : rule.critRate;
  const probability = rate === undefined ? null : Math.min(1, Math.max(0, rate));
  const ordinaryMultiplier = rule.mode !== 'disabled' && rule.didCrit ? 1 + rule.critDamage : 1;
  const dotMultiplier = 1;
  return {
    rule: { ...rule }, probability, ordinaryMultiplier, dotMultiplier,
    ...selectCriticalMultiplier(kind, ordinaryMultiplier, dotMultiplier),
  };
}
