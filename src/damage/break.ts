import { additiveMultiplier, calculateDefense, calculateMitigation, calculateResistance, finite, originalMultiplier } from './calculate.js';
import { breakLevelBase } from './break-levels.js';
import type { Adjustment, DamageRequest, DamageResult, ToughnessState } from './types.js';
import { adjustments, assertLevel, DamageError, fields, number, option, validateDefense, validateResistance } from './validation.js';

const directMultipliers = {
  physical: 2, fire: 2, ice: 1, thunder: 1, wind: 1.5, quantum: 0.5, imaginary: 0.5,
} as const;
export const elements = Object.keys(directMultipliers) as (keyof typeof directMultipliers)[];
const dotElements = ['physical', 'fire', 'thunder', 'wind'] as const;

interface BreakDamageParameters {
  readonly attackerLevel: number;
  /** Maximum toughness in raw units. A standard single-target basic attack reduces 30 raw units. */
  readonly maxToughness: number;
  readonly breakEffect: number;
  readonly vulnerabilities?: readonly Adjustment[];
  readonly reductions?: readonly Adjustment[];
  readonly breakBoosts?: readonly Adjustment[];
}

type BreakDamageSource =
  | { readonly kind: 'direct'; readonly layer?: 'normal' | 'extra'; readonly element: keyof typeof directMultipliers }
  | { readonly kind: 'dot'; readonly element: 'physical'; readonly targetMaxHp: number; readonly elite: boolean }
  | { readonly kind: 'dot'; readonly element: 'fire' | 'thunder' }
  | { readonly kind: 'dot'; readonly element: 'wind'; readonly stacks: number }
  | { readonly kind: 'frozen'; readonly element: 'ice' }
  | { readonly kind: 'entanglement'; readonly element: 'quantum'; readonly stacks: number };

export type BreakDamageRequest = BreakDamageParameters & (
  | (Extract<BreakDamageSource, { readonly kind: 'direct' }> & Pick<DamageRequest, 'defense' | 'resistance' | 'original'>)
  | (Exclude<BreakDamageSource, { readonly kind: 'direct' }> & {
    readonly toughness: ToughnessState;
    readonly defense: Omit<DamageRequest['defense'], 'ignores'>;
    readonly resistance: Omit<DamageRequest['resistance'], 'penetrations'>;
  })
);

export interface BreakDamageResult {
  readonly kind: BreakDamageRequest['kind'];
  readonly element: BreakDamageRequest['element'];
  readonly levelBase: number;
  /** Element's base-damage factor for this category, including active stacks or the Bleed cap factor. */
  readonly elementMultiplier: number;
  readonly maxToughnessMultiplier: number;
  readonly baseDamage: number;
  readonly breakEffect: number;
  readonly breakEffectMultiplier: number;
  readonly original?: DamageResult['original'];
  readonly breakBoost: DamageResult['boost'];
  readonly defense: DamageResult['defense'];
  readonly resistance: DamageResult['resistance'];
  readonly vulnerability: DamageResult['vulnerability'];
  readonly mitigation: DamageResult['mitigation'];
  readonly damage: number;
}

function assertStacks(stacks: unknown): void {
  if (typeof stacks !== 'number' || !Number.isInteger(stacks) || stacks < 1 || stacks > 5) {
    throw new DamageError('request.stacks', 'expected an integer from 1 to 5');
  }
}

export function assertBreakDamageRequest(input: unknown): asserts input is BreakDamageRequest {
  const path = 'request';
  const common = ['kind', 'element', 'attackerLevel', 'maxToughness', 'breakEffect', 'defense',
    'resistance', 'vulnerabilities', 'reductions', 'breakBoosts'];
  const candidate = fields(input, path, [...common, 'original', 'layer', 'toughness', 'targetMaxHp', 'elite', 'stacks']);
  const kind = option(candidate.kind, `${path}.kind`, ['direct', 'dot', 'frozen', 'entanglement']);
  const allowedElements = { direct: elements, dot: dotElements, frozen: ['ice'], entanglement: ['quantum'] } as const;
  const element = option(candidate.element, `${path}.element`, allowedElements[kind]);
  const allowed = [...common, ...(kind === 'direct' ? ['original', 'layer'] : ['toughness'])];
  if (kind === 'dot' && element === 'physical') allowed.push('targetMaxHp', 'elite');
  if (kind === 'entanglement' || kind === 'dot' && element === 'wind') allowed.push('stacks');
  const request = fields(candidate, path, allowed);
  if (kind === 'direct' && 'layer' in request) option(request.layer, 'request.layer', ['normal', 'extra']);
  if (kind !== 'direct') option(request.toughness, `${path}.toughness`, ['unbroken', 'broken', 'none']);
  if (allowed.includes('stacks')) assertStacks(request.stacks);
  if (allowed.includes('targetMaxHp')) {
    number(request.targetMaxHp, `${path}.targetMaxHp`, 'nonnegative');
    if (typeof request.elite !== 'boolean') throw new DamageError(`${path}.elite`, 'expected a boolean');
  }

  assertLevel(request.attackerLevel, `${path}.attackerLevel`);
  number(request.maxToughness, `${path}.maxToughness`, 'nonnegative');
  number(request.breakEffect, `${path}.breakEffect`);
  if (request.breakEffect < -1) throw new DamageError(`${path}.breakEffect`, 'expected at least -1');
  validateDefense(request.defense, `${path}.defense`, kind === 'direct');
  validateResistance(request.resistance, `${path}.resistance`, kind === 'direct');
  adjustments(request, 'vulnerabilities', path);
  adjustments(request, 'breakBoosts', path);
  adjustments(request, 'original', path);
  adjustments(request, 'reductions', path, 'unit');
}

function baseFor(request: BreakDamageRequest, levelBase: number, maxToughnessMultiplier: number) {
  const toughnessBase = levelBase * maxToughnessMultiplier;
  switch (request.kind) {
    case 'direct': {
      const elementMultiplier = directMultipliers[request.element];
      return { elementMultiplier, baseDamage: toughnessBase * elementMultiplier };
    }
    case 'frozen':
      return { elementMultiplier: 1, baseDamage: levelBase };
    case 'entanglement': {
      const elementMultiplier = 0.6 * request.stacks;
      return { elementMultiplier, baseDamage: toughnessBase * elementMultiplier };
    }
    case 'dot':
      switch (request.element) {
        case 'physical': {
          const hpRatio = request.elite ? 0.07 : 0.16;
          return { elementMultiplier: 2, baseDamage: Math.min(request.targetMaxHp * hpRatio, 2 * toughnessBase) };
        }
        case 'fire':
          return { elementMultiplier: 1, baseDamage: levelBase };
        case 'thunder':
          return { elementMultiplier: 2, baseDamage: levelBase * 2 };
        case 'wind':
          return { elementMultiplier: request.stacks, baseDamage: levelBase * request.stacks };
      }
  }
}

export function calculateBreakDamage(request: BreakDamageRequest): BreakDamageResult {
  assertBreakDamageRequest(request);
  const { attackerLevel, element, kind, breakEffect } = request;
  const levelBase = breakLevelBase(attackerLevel);
  if (levelBase === undefined) throw new DamageError('request.attackerLevel', 'level is absent from the pinned break damage table');
  const maxToughnessMultiplier = 0.5 + request.maxToughness / 120;
  const { elementMultiplier, baseDamage } = baseFor(request, levelBase, maxToughnessMultiplier);
  const breakEffectMultiplier = 1 + breakEffect;
  const original = kind === 'direct' && request.original?.length ? originalMultiplier(request.original) : undefined;
  const breakBoost = additiveMultiplier(request.breakBoosts, 'result.breakBoost');
  const defense = calculateDefense(request.defense, attackerLevel);
  const resistance = calculateResistance(request.resistance);
  const vulnerability = additiveMultiplier(request.vulnerabilities, 'result.vulnerability');
  const mitigation = calculateMitigation(request.reductions, kind === 'direct' ? (request.layer === 'extra' ? 'broken' : 'unbroken') : request.toughness);
  const damage = [breakBoost, defense, resistance, vulnerability, mitigation]
    .reduce((total, zone) => finite(total * zone.multiplier, 'result.damage'),
      baseDamage * breakEffectMultiplier * (original?.multiplier ?? 1));
  return { kind, element, levelBase, elementMultiplier, maxToughnessMultiplier, baseDamage, breakEffect,
    breakEffectMultiplier, ...(original ? { original } : {}), breakBoost, defense, resistance, vulnerability, mitigation, damage };
}
