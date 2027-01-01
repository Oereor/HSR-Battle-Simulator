import { damageSource, settleDamageTerms } from './damage-aggregation.js';
import { damageCredit } from './recovery.js';
import { calculateSuperBreakDamage } from '../damage/special.js';
import type { BreakDamageHookContext, Conversion, SuperBreakDamageTrace, ToughnessRecord } from './types.js';
import { isBroken } from './toughness.js';
import { calculateBreakDamage } from '../damage/break.js';
import type { BreakDamageRequest } from '../damage/break.js';
import type { ToughnessState } from '../damage/types.js';
import { damageTerms, getDefense, targetDamageTerms } from './hit.js';
import { alive, applyAttackDamage, bounded, entityAt } from './state.js';
import type { BattleState } from './state.js';
import type { BattleView, BreakDamageTrace, Effect, Element, EntityProfile, EntityState, Modifier } from './types.js';

const elementalBreaks = {
  physical: { label: '裂伤', turns: 2, delay: 0, control: false },
  fire: { label: '灼烧', turns: 2, delay: 0, control: false },
  ice: { label: '冻结', turns: 1, delay: 0, control: true },
  thunder: { label: '触电', turns: 2, delay: 0, control: false },
  wind: { label: '风化', turns: 2, delay: 0, control: false },
  quantum: { label: '纠缠', turns: 1, delay: 0.2, control: true },
  imaginary: { label: '禁锢', turns: 1, delay: 0.3, control: true },
} as const;

export interface BreakOrigin {
  readonly actor: string;
  readonly target: string;
  readonly element: Element;
  readonly attack: string;
  readonly hit: number;
  readonly cause: string;
  /** Standalone break-formula damage follows the target's current toughness state. */
  readonly coefficient?: number;
  readonly layer?: 'normal' | 'extra';
  readonly attackerLevel: number;
  readonly breakEffect: number;
  readonly breakBoost?: number;
  readonly maxToughness: number;
  readonly attackerModifiers?: readonly Pick<Modifier, 'key' | 'source'>[];
}

export function captureBreak(view: BattleView, input: Pick<BreakOrigin, 'actor' | 'target' | 'element' | 'attack' | 'hit' | 'cause'>,
  attacker: EntityState, target: EntityState): BreakOrigin {
  return {
    ...input, attackerLevel: attacker.definition.level, maxToughness: target.definition.toughness ?? 0,
    breakBoost: view.stat(input.actor, 'break_boost'),
    breakEffect: attacker.definition.stats.break_dmg ? view.stat(input.actor, 'break_dmg') : 0,
    ...(input.element === 'wind' ? { attackerModifiers: view.modifiers.filter(({ holder }) => holder === input.actor)
      .map(({ key, source }) => ({ key, source })) } : {}),
  };
}

export function toughnessState(entity: EntityState): ToughnessState {
  if (!entity.definition.toughness) return 'none';
  return isBroken(entity) ? 'broken' : 'unbroken';
}

export function effectProbability(base: number, hit: number, resistance: number, specialResistance = 0): number {
  return bounded(base * (1 + hit) * (1 - resistance) * (1 - specialResistance), 0, 1);
}

export function breakProbability(view: BattleView, origin: BreakOrigin, attacker: EntityState, target: EntityState): number {
  if (target.definition.breakEffectImmunities?.includes(origin.element)) return 0;
  return effectProbability(1.5,
    attacker.definition.stats.effect_hit ? view.stat(origin.actor, 'effect_hit') : 0,
    target.definition.stats.effect_res ? view.stat(origin.target, 'effect_res') : 0,
    target.definition.breakEffectResistance?.[origin.element] ?? 0);
}

export function breakStatusName(element: Element): string {
  return elementalBreaks[element].label;
}

export function breakStatus(view: BattleView, cause: BreakOrigin, target: EntityState): readonly Effect[] {
  const { element, actor, target: holder } = cause;
  const rule = elementalBreaks[element];
  const key = 'weakness-break:' + element;
  const previous = view.modifiers.find((modifier) => modifier.key === key && modifier.holder === holder && modifier.source === actor);
  const id = key + ':' + cause.cause + (cause.layer === 'extra' ? ':extra' : '');
  const modifier: Modifier = {
    id, key, name: rule.label, holder, source: actor, blocksAction: rule.control,
    lifetime: { entity: holder, turns: rule.turns, firstTurn: target.turns + 1, boundary: 'start' },
    stacks: element === 'wind' ? Math.min(5, (previous?.stacks ?? 0) + (target.definition.elite ? 3 : 1)) : 1,
    values: { debuff: 1, control: Number(rule.control) },
    breakEffect: cause, dot: ['physical', 'wind', 'fire', 'thunder'].includes(element),
    ...(element === 'imaginary' ? { resolved: [{
      id: id + ':spd', source: { instanceId: id, effectId: key, entity: actor },
      target: { entity: holder, stat: 'spd' }, layer: 'convertible', operation: 'whiteRatio', value: -0.1,
    }] } : {}),
  };
  return [
    ...(previous ? [{ kind: 'removeModifier' as const, id: previous.id, reason: 'replaced' }] : []),
    { kind: 'modifier', modifier },
    ...(rule.delay ? [{ kind: 'breakDelay' as const, reason: element === 'imaginary' ? 'imaginary' as const : 'quantum' as const,
      targets: [{ entity: holder, ratio: -rule.delay * (1 + cause.breakEffect) }] }] : []),
  ];
}

function breakTerms(view: BattleView, profiles: ReadonlyMap<string, EntityProfile>, defender: EntityState,
  damageContext: BreakDamageHookContext) {
  const { actor, target, element } = damageContext;
  const defense = view.explain({ entity: target, stat: 'def', view: 'effective' });
  const targetTerms = targetDamageTerms(view, actor, target, element);
  const outgoing = view.modifiers.flatMap(({ id, holder, damageDealt }) => {
    if (holder !== actor || !damageDealt || damageDealt.categories) return [];
    const { original, ...rest } = damageDealt;
    return [damageSource(id, original === undefined ? rest : { ...rest, original: [original] })];
  });
  const hooks = view.entities.flatMap(({ definition, hp }) => {
    const profile = hp > 0 ? profiles.get(definition.profile) : undefined;
    return profile ? [profile, ...(profile.behaviors ?? [])].flatMap(behavior => {
      if (!behavior.breakDamage) return [];
      const term = { ...behavior.breakDamage(damageContext, view, definition.id) };
      // Only direct break accepts hook-supplied original multipliers.
      if (damageContext.kind !== 'direct' && term.original) {
        delete term.original;
        if (term.aggregation) {
          const aggregation = { ...term.aggregation };
          delete aggregation.original;
          term.aggregation = aggregation;
        }
      }
      return [damageSource(definition.id + '/' + behavior.id, term)];
    }) : [];
  });
  const adjustments = settleDamageTerms([...targetTerms, ...outgoing, ...hooks]);
  const original = damageTerms(...adjustments.flatMap(term => term.original ?? []));
  const defenseInputs = getDefense(defense);
  const common = {
    defense: { ...defenseInputs, reductions: [
      ...(defenseInputs.reductions ?? []), ...damageTerms(...adjustments.map(term => term.defenseReduction)),
    ] },
    resistance: {
      base: defender.definition.resistances?.[element] ?? 0,
      boosts: damageTerms(...adjustments.map((term) => term.resistanceBoost)),
      reductions: damageTerms(...adjustments.map((term) => term.resistanceReduction)),
    },
    vulnerabilities: damageTerms(...adjustments.map((term) => term.vulnerabilities)),
    reductions: damageTerms(...adjustments.map((term) => term.reductions)),
    breakBoosts: damageTerms(...adjustments.map((term) => term.breakBoost)),
  };
  return { defense, common, adjustments, original, immediate: {
    defense: { ...common.defense, ignores: damageTerms(...adjustments.map(term => term.defenseIgnore)) },
    resistance: { ...common.resistance, penetrations: damageTerms(...adjustments.map(term => term.penetration)) },
  } };
}

function commitDamage(state: BattleState, id: string, actor: string, target: string, damage: number,
  deferDefeat: boolean, attack?: string) {
  const attackView = attack ? state.view() : undefined;
  const credit = damageCredit(state.current().modifiers.values(), entityAt(state.current(), target), damage, false);
  let shieldAbsorbed = 0;
  const facts = state.commit(id, (draft, publish) => {
    publish({ kind: 'damage', actor, target, damageId: id, amount: credit.creditedDamage ?? damage, ...(attack ? { attack } : {}) });
    shieldAbsorbed = applyAttackDamage(draft, target, damage, actor, publish, deferDefeat, attackView, attack);
  });
  return { facts, credit: { ...credit, ...(shieldAbsorbed > 0 ? { shieldAbsorbed } : {}) } };
}

export interface ConversionBatch {
  readonly provider: string;
  readonly conversion: Conversion;
  readonly records: readonly ToughnessRecord[];
}

export function resolveConversion(state: BattleState, profiles: ReadonlyMap<string, EntityProfile>, id: string,
  batch: ConversionBatch, deferDefeat: boolean) {
  const { records, provider, conversion } = batch;
  const first = records[0]!;
  const { actor, element, coefficient, scope } = conversion;
  const { target, attack } = first;
  const view = state.view();
  const defender = entityAt(state.current(), target);
  const { defense, common, immediate, adjustments, original } = breakTerms(view, profiles, defender,
    { actor, element, target, kind: 'super-break' });
  const read = (stat: 'break_dmg' | 'break_boost' | 'super_break_boost') => view.explain({ entity: actor, stat, view: 'effective' });
  const effect = read('break_dmg');
  const boost = read('break_boost');
  const superBoost = read('super_break_boost');
  const result = calculateSuperBreakDamage({
    ...common, ...immediate, kind: 'super-break', element, attackerLevel: entityAt(state.current(), actor).definition.level,
    eligibleToughnessReduction: records.reduce((sum, item) => sum + item.potential, 0),
    conversionMultiplier: conversion.multiplier, breakEffect: effect.value,
    breakBoosts: [...common.breakBoosts, ...damageTerms(boost.value)],
    superBreakBoosts: damageTerms(superBoost.value, ...adjustments.map(term => term.superBreakBoost)),
    ...(original.length ? { original } : {}),
    toughness: coefficient === 'settlement' ? toughnessState(defender) : first.brokenBefore ? 'broken' : 'unbroken',
  });
  const { facts, credit } = commitDamage(state, id, actor, target, result.damage, deferDefeat, attack);
  const detail: SuperBreakDamageTrace = {
    id, kind: 'super-break', element, attack, provider, conversion: conversion.id, scope, coefficient, records,
    actor, target, sourceTeam: entityAt(state.current(), actor).definition.team, ...credit, reads: [effect, boost, superBoost, defense], result,
    hpBefore: defender.hp, hpAfter: entityAt(state.current(), target).hp,
    toughnessBefore: defender.toughness, toughnessAfter: defender.toughness,
  };
  return { detail, facts };
}

export function resolveBreak(
  state: BattleState,
  profiles: ReadonlyMap<string, EntityProfile>,
  origin: BreakOrigin,
  id: string,
  modifier?: Modifier,
  deferDefeat = false,
): { readonly detail: BreakDamageTrace; readonly facts: ReturnType<BattleState['commit']> } | undefined {
  const { actor, target, element, attackerLevel, maxToughness } = origin;
  if ((!alive(state.current(), target) && !deferDefeat) || (modifier && element === 'imaginary')) return;
  const view = state.view();
  const defender = entityAt(state.current(), target);
  const delayed = modifier && element !== 'imaginary' ? delayedRequest(defender, element, modifier.stacks ?? 1) : undefined;
  // Scenario C 199s: Complete Combustion expired before the burn tick.
  // Keep the origin snapshot for departed sources and other delayed break types.
  const liveBurn = delayed && element === 'fire' && alive(state.current(), actor) &&
    entityAt(state.current(), actor).definition.stats.break_dmg;
  const breakEffect = liveBurn ? view.stat(actor, 'break_dmg') : origin.breakEffect;
  const damageContext = { actor, target, element, kind: delayed?.kind ?? 'direct',
    ...(modifier && origin.attackerModifiers ? { attackerModifiers: origin.attackerModifiers } : {}) } as const;
  const { defense, common, immediate, original } = breakTerms(view, profiles, defender, damageContext);
  const base = { ...common, attackerLevel, maxToughness, breakEffect,
    breakBoosts: [...common.breakBoosts, ...damageTerms(origin.breakBoost)] };
  const request: BreakDamageRequest = delayed ? { ...base, ...delayed, ...(original.length ? { original } : {}) } : {
    ...base, ...immediate, kind: 'direct', element,
    layer: origin.coefficient !== undefined && toughnessState(defender) !== 'unbroken' ? 'extra' : origin.layer ?? 'normal',
    original: [
      ...original,
      ...(origin.coefficient === undefined ? [] : [{ value: origin.coefficient }]),
    ],
  };
  const result = calculateBreakDamage(request);
  const attack = modifier || origin.coefficient !== undefined ? undefined : origin.attack;
  const { facts, credit } = commitDamage(state, id, actor, target, result.damage, deferDefeat, attack);
  return {
    detail: {
      id, kind: 'break', element, ...(delayed?.kind === 'dot' ? { damageKind: 'dot' as const } : {}), origin, ...(modifier ? { modifier: modifier.id } : {}),
      actor, target, sourceTeam: entityAt(state.current(), actor).definition.team, ...credit, reads: [defense], result,
      hpBefore: defender.hp, hpAfter: entityAt(state.current(), target).hp,
      toughnessBefore: defender.toughness, toughnessAfter: defender.toughness,
    }, facts,
  };
}

function delayedRequest(target: EntityState, element: Exclude<Element, 'imaginary'>, stacks: number):
  Omit<Extract<BreakDamageRequest, { kind: 'dot'; element: 'physical' }>,
    'attackerLevel' | 'maxToughness' | 'breakEffect' | 'defense' | 'resistance'> |
  { kind: 'dot'; element: 'fire' | 'thunder'; toughness: ToughnessState } |
  { kind: 'dot'; element: 'wind'; toughness: ToughnessState; stacks: number } |
  { kind: 'entanglement'; element: 'quantum'; toughness: ToughnessState; stacks: number } |
  { kind: 'frozen'; element: 'ice'; toughness: ToughnessState } {
  const toughness = toughnessState(target);
  switch (element) {
    case 'physical': return { kind: 'dot', element, toughness, targetMaxHp: target.maxHp, elite: target.definition.elite ?? false };
    case 'fire':
    case 'thunder': return { kind: 'dot', element, toughness };
    case 'wind': return { kind: 'dot', element, toughness, stacks };
    case 'quantum': return { kind: 'entanglement', element, toughness, stacks };
    case 'ice': return { kind: 'frozen', element, toughness };
  }
}
