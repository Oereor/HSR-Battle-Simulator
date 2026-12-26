import { elements } from './break.js';
import type { BreakDamageRequest } from './break.js';
import { breakLevelBase, elationLevelBase } from './break-levels.js';
import { additiveMultiplier, calculateCritical, calculateDefense, calculateMitigation, calculateResistance, finite, originalMultiplier } from './calculate.js';
import type { Adjustment, DamageKind, DamageRequest } from './types.js';
import { adjustments, assertLevel, DamageError, fields, number, option, validateCritical, validateDefense, validateResistance } from './validation.js';

export type CalculationKind = DamageKind | 'break' | 'break-dot' | 'frozen' | 'entanglement' | 'super-break' | 'elation' | 'true';
export type DamageCategory = CalculationKind | 'delayed-break';

export function matchesDamageCategory(kind: CalculationKind, category: DamageCategory): boolean {
  if (kind === category) return true;
  const delayed = kind === 'break-dot' || kind === 'frozen' || kind === 'entanglement';
  if (category === 'break') return delayed || kind === 'super-break';
  if (category === 'dot') return kind === 'break-dot';
  return category === 'delayed-break' && delayed;
}

// These OnBeforeHitAll predicates select ElementDamage. Delayed break ticks
// have their own attack types and do not take attacker DEF ignore.
export function isImmediateBreak(kind: BreakDamageRequest['kind'] | 'super-break') {
  const category = kind === 'direct' ? 'break' : kind === 'dot' ? 'break-dot' : kind;
  return matchesDamageCategory(category, 'break') && !matchesDamageCategory(category, 'delayed-break');
}

interface Common extends Pick<DamageRequest, 'attackerLevel' | 'defense' | 'resistance' | 'reductions' | 'vulnerabilities' | 'toughness'> {
  readonly element: BreakDamageRequest['element'];
}

export interface SuperBreakDamageRequest extends Common {
  readonly kind: 'super-break';
  /** Raw units. A standard basic attack reduces 30. */
  readonly eligibleToughnessReduction: number;
  readonly conversionMultiplier: number;
  readonly breakEffect: number;
  readonly breakBoosts?: readonly Adjustment[];
  readonly superBreakBoosts?: readonly Adjustment[];
  readonly original?: readonly Adjustment[];
}

export interface ElationDamageRequest extends Common {
  readonly kind: 'elation';
  readonly original?: readonly Adjustment[];
  readonly skillMultiplier: number;
  readonly elation: number;
  readonly merrymake: number;
  readonly effectivePunchline: number;
  readonly critical: DamageRequest['critical'];
}

function validate(input: unknown, kind: 'super-break' | 'elation', extra: string[]) {
  const data = fields(input, 'request', ['kind', 'element', 'attackerLevel', 'defense', 'resistance',
    'vulnerabilities', 'reductions', 'toughness', ...extra]);
  option(data.kind, 'request.kind', [kind]);
  option(data.element, 'request.element', elements);
  option(data.toughness, 'request.toughness', ['unbroken', 'broken', 'none']);
  assertLevel(data.attackerLevel, 'request.attackerLevel');
  validateDefense(data.defense, 'request.defense', true);
  validateResistance(data.resistance, 'request.resistance', true);
  adjustments(data, 'vulnerabilities', 'request');
  adjustments(data, 'reductions', 'request', 'unit');
  return data;
}

function targetZones(request: Common, sourceDamage: number) {
  const defense = calculateDefense(request.defense, request.attackerLevel);
  const resistance = calculateResistance(request.resistance);
  const vulnerability = additiveMultiplier(request.vulnerabilities, 'result.vulnerability');
  const mitigation = calculateMitigation(request.reductions, request.toughness);
  const damage = [defense, resistance, vulnerability, mitigation].reduce((v, zone) =>
    finite(v * zone.multiplier, 'result.damage'), sourceDamage);
  return { defense, resistance, vulnerability, mitigation, damage };
}

export function assertSuperBreakDamageRequest(input: unknown): asserts input is SuperBreakDamageRequest {
  const data = validate(input, 'super-break', ['eligibleToughnessReduction', 'conversionMultiplier', 'breakEffect',
    'breakBoosts', 'superBreakBoosts', 'original']);
  for (const key of ['eligibleToughnessReduction', 'conversionMultiplier']) number(data[key], 'request.' + key, 'nonnegative');
  number(data.breakEffect, 'request.breakEffect');
  if (data.breakEffect < -1) throw new DamageError('request.breakEffect', 'expected at least -1');
  for (const key of ['breakBoosts', 'superBreakBoosts', 'original']) adjustments(data, key, 'request');
}

export function calculateSuperBreakDamage(request: SuperBreakDamageRequest) {
  assertSuperBreakDamageRequest(request);
  const { kind, element, attackerLevel, eligibleToughnessReduction, conversionMultiplier, breakEffect } = request;
  const levelBase = breakLevelBase(attackerLevel);
  if (levelBase === undefined) throw new DamageError('request.attackerLevel', 'missing break level');
  const baseDamage = levelBase * (eligibleToughnessReduction / 30) * conversionMultiplier;
  const breakEffectMultiplier = 1 + breakEffect;
  const breakBoost = additiveMultiplier(request.breakBoosts, 'result.breakBoost');
  const superBreakBoost = additiveMultiplier(request.superBreakBoosts, 'result.superBreakBoost');
  const original = request.original?.length ? originalMultiplier(request.original) : undefined;
  return { kind, element, levelBase, eligibleToughnessReduction, conversionMultiplier, baseDamage, breakEffect,
    breakEffectMultiplier, breakBoost, superBreakBoost, ...(original ? { original } : {}),
    ...targetZones(request, baseDamage * breakEffectMultiplier * breakBoost.multiplier * superBreakBoost.multiplier * (original?.multiplier ?? 1)) };
}

export function assertElationDamageRequest(input: unknown): asserts input is ElationDamageRequest {
  const keys = ['skillMultiplier', 'elation', 'merrymake', 'effectivePunchline'];
  const data = validate(input, 'elation', [...keys, 'critical', 'original']);
  adjustments(data, 'original', 'request');
  for (const key of keys) number(data[key], 'request.' + key, 'nonnegative');
  validateCritical(data.critical);
}

export function calculateElationDamage(request: ElationDamageRequest) {
  assertElationDamageRequest(request);
  const { kind, element, attackerLevel, skillMultiplier, effectivePunchline, elation, merrymake } = request;
  const levelBase = elationLevelBase(attackerLevel);
  if (levelBase === undefined) throw new DamageError('request.attackerLevel', 'missing elation level');
  const original = originalMultiplier(request.original);
  const baseDamage = levelBase * skillMultiplier;
  const punchlineMultiplier = 1 + 5 * (effectivePunchline / (effectivePunchline + 240));
  const critical = calculateCritical('skill', request.critical);
  return { kind, element, levelBase, ...(request.original?.length ? { original } : {}), skillMultiplier, baseDamage, effectivePunchline, punchlineMultiplier,
    elationMultiplier: 1 + elation, merrymakeMultiplier: 1 + merrymake, critical,
    ...targetZones(request, baseDamage * original.multiplier * (1 + elation) * (1 + merrymake) * punchlineMultiplier * critical.multiplier) };
}

export type SuperBreakDamageResult = ReturnType<typeof calculateSuperBreakDamage>;
export type ElationDamageResult = ReturnType<typeof calculateElationDamage>;
