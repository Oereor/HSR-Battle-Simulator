import { damageSource, settleDamageTerms, type DamageTerm } from './damage-aggregation.js';
import { hasDamageCategory } from './attack-category.js';
import { damageCredit } from './recovery.js';
import { energyGain } from './energy.js';
import { applyToughness, planToughness } from './toughness.js';
import { calculateElationDamage } from '../damage/special.js';
import { calculateDamage } from '../damage/calculate.js';
import type { Adjustment, DamageRequest } from '../damage/types.js';
import type { StatBreakdown, StatKey } from '../stat/types.js';
import { applyAttackDamage, applyEffect, bounded, entityAt } from './state.js';
import type { BattleState, FactInput } from './state.js';
import type { Attack, BattleView, DamageAdjustment, DamageTrace, Effect, ElationDamageTrace, Element, EntityProfile, Hit, Modifier } from './types.js';

export function damageTerms(...values: readonly (number | undefined)[]): Adjustment[] {
  return values.filter((value): value is number => value !== undefined && value !== 0).map((value) => ({ value }));
}

export function criticalChance(state: BattleState, actor: string, hit: Hit, adjustments: readonly DamageAdjustment[]): number {
  if (hit.crit !== undefined) return Number(hit.crit);
  return bounded(readOptional(state, hit.elation?.statSource ?? actor, 'crit_rate') +
    adjustments.reduce((sum, term) => sum + (term.critRate ?? 0), 0), 0, 1);
}

export function damageAdjustments(view: BattleView, profiles: ReadonlyMap<string, EntityProfile>,
  attack: Attack, hit: Hit, target: string): DamageTerm[] {
  const modifiers = view.modifiers.flatMap(({ id, holder, damageDealt }): DamageTerm[] => {
    if (holder !== attack.actor || !damageDealt ||
      damageDealt.categories && !damageDealt.categories.some(category => hasDamageCategory(attack, category))) return [];
    const { original, penetration, aggregation } = damageDealt;
    return [damageSource(id, { ...(aggregation && { aggregation }),
      ...(original === undefined ? {} : { original: [original] }), ...(penetration === undefined ? {} : { penetration }) })];
  });
  const targetTerms = targetDamageTerms(view, attack.actor, target, attack.element, attack);
  const direct = hit.aggregation ? [damageSource('hit/' + attack.actor, hit)] : [];
  return settleDamageTerms([...direct, ...targetTerms, ...modifiers, ...view.entities.flatMap(entity => {
    const profile = entity.hp > 0 ? profiles.get(entity.definition.profile) : undefined;
    if (!profile) return [];
    return [profile, ...(profile.behaviors ?? [])].flatMap(behavior =>
      behavior.hit ? [damageSource(entity.definition.id + '/' + behavior.id,
        behavior.hit({ attack, hit, target }, view, entity.definition.id))] : []);
  })]);
}

function readOptional(state: BattleState, id: string, key: StatKey): number {
  return entityAt(state.current(), id).definition.stats[key] ? state.view().stat(id, key) : 0;
}

export function getDefense(detail: StatBreakdown): DamageRequest['defense'] {
  const { seed } = detail;
  const base = seed.white;
  if (base === undefined) throw new Error(`Missing base DEF for ${detail.ref.entity}`);
  const seededRatio = seed.sources?.filter((source) => source.bucket === 'ratio')
    .reduce((sum, source) => sum + source.value, 0) ?? 0;
  const ratio = detail.contributions.reduce((sum, entry) =>
    sum + (!entry.suppressed && entry.kind === 'resolved' && entry.operation === 'whiteRatio' ? entry.value : 0), seededRatio);
  const flat = detail.value - base * (1 + ratio);
  return { base, flat: damageTerms(flat), boosts: damageTerms(Math.max(0, ratio)), reductions: damageTerms(Math.max(0, -ratio)) };
}

export function targetDamageTerms(view: BattleView, actor: string, target: string, element: Element, attack?: Attack) {
  const attackerTeam = view.entities.find(({ definition }) => definition.id === actor)?.definition.team;
  return view.modifiers.flatMap(({ id, holder, damageTaken }) =>
    holder === target && damageTaken && (damageTaken.element === undefined || damageTaken.element === element) &&
      (damageTaken.damageCategory === undefined || attack && hasDamageCategory(attack, damageTaken.damageCategory)) &&
      (damageTaken.attackerTeam === undefined || damageTaken.attackerTeam === attackerTeam) ? [damageSource(id, damageTaken)] : []);
}

export function resolveHit(
  state: BattleState,
  profiles: ReadonlyMap<string, EntityProfile>,
  attack: Attack,
  hit: Hit,
  target: string,
  attackId: string,
  hitNumber: number,
  didCrit: boolean,
  damageId: string,
  settlement: 'immediate' | 'deferred' | 'pendingDefeat' = 'immediate',
  transfer?: Modifier['lethalDamageTransfer'],
  adjustment = damageAdjustments(state.view(), profiles, attack, hit, target),
): { readonly detail: DamageTrace | ElationDamageTrace; readonly facts: ReturnType<BattleState['commit']> } {
  const view = state.view();
  const attacker = entityAt(state.current(), attack.actor);
  const statSource = hit.elation?.statSource ?? attack.actor;
  const defender = entityAt(state.current(), target);
  const reads: StatBreakdown[] = [];
  const read = (entity: string, stat: StatKey) => {
    if (!entityAt(state.current(), entity).definition.stats[stat]) return 0;
    const detail = view.explain({ entity, stat, view: 'effective' });
    reads.push(detail);
    return detail.value;
  };
  const defense = view.explain({ entity: target, stat: 'def', view: 'effective' });
  reads.push(defense);
  const toughness = planToughness(view, defender, attack.actor, attack.element, hit.toughness ?? 0,
    hit.ignoreWeakness ?? 0, !!hit.fixedToughness);
  const maxToughness = defender.definition.toughness ?? 0;
  if (hit.elation && (attack.trueDamage || hit.flat !== undefined || hit.scaling)) {
    throw new Error('欢愉伤害不能同时使用真伤或普通基础伤害');
  }
  const reference = hit.scaling ? read(hit.scaling.entity ?? attack.actor, hit.scaling.stat) * hit.scaling.ratio : 0;
  if (hit.crit !== false) read(statSource, 'crit_rate');
  const elementBoost: StatKey = `${attack.element}_dmg`;
  // A grouped hit already contributed its scalar fields to the same pool as live hooks.
  const direct = hit.aggregation ? undefined : hit;
  const request: DamageRequest = {
    kind: attack.damageKind ?? 'skill',
    base: { mode: 'evaluated', value: reference + (hit.flat ?? 0) },
    original: damageTerms(...(direct?.original ?? []), ...adjustment.flatMap(entry => entry.original ?? [])),
    critical: hit.crit === false ? { mode: 'disabled' } : {
      mode: 'normal', didCrit, critRate: criticalChance(state, attack.actor, hit, adjustment),
      critDamage: read(statSource, 'crit_dmg') + (direct?.critDamage ?? 0)
        + adjustment.reduce((sum, entry) => sum + (entry.critDamage ?? 0), 0),
    },
    boosts: hit.elation ? [] :
      damageTerms(read(attack.actor, 'all_dmg'), read(attack.actor, elementBoost), direct?.boosts,
        ...adjustment.map((entry) => entry.boosts)),
    effectiveWeaken: bounded(view.modifiers.reduce((ratio, modifier) =>
      modifier.holder === attack.actor ? ratio + (modifier.values?.effectiveWeaken ?? 0) : ratio, 0), 0, 1),
    attackerLevel: attacker.definition.level,
    defense: { ...getDefense(defense), ignores: damageTerms(direct?.defenseIgnore, ...adjustment.map((entry) => entry.defenseIgnore)) },
    resistance: { base: defender.definition.resistances?.[attack.element] ?? 0,
      boosts: damageTerms(...adjustment.map((entry) => entry.resistanceBoost)),
      reductions: damageTerms(...adjustment.map((entry) => entry.resistanceReduction)),
      penetrations: damageTerms(direct?.penetration, ...adjustment.map((entry) => entry.penetration)) },
    vulnerabilities: damageTerms(direct?.vulnerabilities, ...adjustment.map((entry) => entry.vulnerabilities)),
    reductions: damageTerms(...adjustment.map((entry) => entry.reductions)),
    toughness: maxToughness === 0 ? 'none' : toughness.brokenBefore ? 'broken' : 'unbroken',
  };
  const calculation = hit.elation ? {
    kind: 'elation' as const, result: calculateElationDamage({
      kind: 'elation', element: attack.element, attackerLevel: entityAt(state.current(), statSource).definition.level,
      skillMultiplier: hit.elation.skillMultiplier, original: request.original ?? [],
      effectivePunchline: hit.elation.effectivePunchline +
        adjustment.reduce((sum, entry) => sum + (entry.effectivePunchlineDelta ?? 0), 0),
      elation: read(statSource, 'elation_dmg'), merrymake: read(statSource, 'merrymake'),
      defense: request.defense, resistance: request.resistance, toughness: request.toughness,
      vulnerabilities: request.vulnerabilities ?? [], reductions: request.reductions ?? [], critical: request.critical,
    }),
  } : { kind: 'regular' as const, ...(attack.trueDamage ? { trueDamage: true } : {}), result: calculateDamage(
    attack.trueDamage || hit.baseDamageOnly ? {
      kind: attack.trueDamage ? 'additional' : request.kind,
      base: request.base, critical: { mode: 'disabled' }, effectiveWeaken: 0, attackerLevel: attacker.definition.level,
      defense: { base: 0 }, resistance: { base: 0 }, toughness: 'none',
      ...(!attack.trueDamage && request.original ? { original: request.original } : {}),
    } : request) };
  const { result } = calculation;
  let remainingDamage = result.damage;
  const bufferCosts: Effect[] = [];
  if (!attack.trueDamage && defender.hp > 0) for (const { damageBuffer } of adjustment) {
    if (!damageBuffer) continue;
    const absorbed = Math.min(remainingDamage * damageBuffer.fraction, damageBuffer.capacity);
    if (absorbed <= 0) continue;
    remainingDamage -= absorbed;
    bufferCosts.push(damageBuffer.spend(absorbed));
  }
  const absorbedDamage = result.damage - remainingDamage;
  const elationRecovery = !!hit.elation || hasDamageCategory(attack, 'basic') &&
    view.modifiers.some(modifier => modifier.holder === attack.actor && modifier.values?.basicAsElationForGluttony === 1);
  const credit = {
    ...(absorbedDamage > 0 ? { creditedDamage: remainingDamage } : {}),
    ...damageCredit(view.modifiers, defender, remainingDamage, elationRecovery),
  };
  let shieldAbsorbed = 0;
  const facts = state.commit(damageId, (draft, publish) => {
    const event: FactInput = {
      kind: 'damage', actor: attack.actor, target, category: attack.damageCategory ?? attack.category, amount: credit.creditedDamage ?? remainingDamage, damageId, attack: attackId,
      ...(attack.categoryAliases?.length ? { categoryAliases: attack.categoryAliases } : {}),
    };
    publish(event);
    for (const cost of bufferCosts) applyEffect(draft, cost, damageId, publish);
    shieldAbsorbed = applyAttackDamage(draft, target, remainingDamage, attack.actor, publish, settlement === 'deferred',
      attack.damageKind === 'additional' || attack.damageKind === 'dot' ? undefined : view, attackId, elationRecovery, transfer, hit.nonlethal);
    const entity = entityAt(draft, target);
    if (entity.hp <= 0 && attack.deferDefeat !== 'chain') return;
    applyToughness(draft, publish, toughness, attack.actor, target, damageId);
    if (hit.energyOnHit !== undefined && entity.definition.team === 'ally') {
      for (const effect of energyGain(view, { origin: 'hit', affected: target, amount: hit.energyOnHit,
        scaling: 'base', source: target })) {
        applyEffect(draft, effect, damageId, publish);
      }
    }
  });
  const updated = entityAt(state.current(), target);
  const presentation = hit.presentation ?? attack.presentation ?? (hit.randomTarget ? { pattern: 'bounce' as const } : undefined);
  return {
    facts, detail: {
      ...(attack.estimate ? { estimate: attack.estimate } : {}),
      element: attack.element, damageKind: attack.damageKind ?? 'skill', sourceTeam: attacker.definition.team,
      ...(presentation ? { attackPresentation: presentation } : {}),
      id: damageId, ...credit, ...calculation, attack: attackId, hit: hitNumber, actor: attack.actor, target, reads,
      ...(absorbedDamage > 0 ? { absorbedDamage } : {}),
      ...(shieldAbsorbed > 0 ? { shieldAbsorbed } : {}),
      ...(settlement === 'pendingDefeat' ? { targetPendingDefeat: true } : {}),
      hpBefore: defender.hp, hpAfter: updated.hp,
      toughnessBefore: toughness.before, toughnessAfter: updated.toughness,
      toughness: updated.hp > 0 || attack.deferDefeat === 'chain' ? toughness : { ...toughness, reason: 'lethal', applied: 0, extraApplied: 0, overflow: 0,
        after: toughness.before, extraAfter: toughness.extraBefore, brokenAfter: toughness.brokenBefore },
    },
  };
}
