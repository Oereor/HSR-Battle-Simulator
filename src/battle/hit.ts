import { calculateElationDamage } from '../damage/special.js';
import { calculateDamage } from '../damage/calculate.js';
import type { Adjustment, DamageRequest } from '../damage/types.js';
import type { StatBreakdown, StatKey } from '../stat/types.js';
import { applyEffect, bounded, changeHp, entityAt, nextPhaseHp, putEntity } from './state.js';
import type { BattleState, FactInput } from './state.js';
import type { Attack, BattleView, DamageAdjustment, DamageTrace, ElationDamageTrace, Element, EntityProfile, Hit, ToughnessTrace } from './types.js';

export function damageTerms(...values: readonly (number | undefined)[]): Adjustment[] {
  return values.filter((value): value is number => value !== undefined && value !== 0).map((value) => ({ value }));
}

export function criticalChance(state: BattleState, actor: string, hit: Hit): number {
  if (hit.crit === false) return 0;
  return bounded(readOptional(state, actor, 'crit_rate'), 0, 1);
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
    sum + (entry.kind === 'resolved' && entry.operation === 'whiteRatio' ? entry.value : 0), seededRatio);
  const flat = detail.value - base * (1 + ratio);
  return { base, flat: damageTerms(flat), boosts: damageTerms(Math.max(0, ratio)), reductions: damageTerms(Math.max(0, -ratio)) };
}

export function targetDamageTerms(view: BattleView, actor: string, target: string, element: Element) {
  const attackerTeam = view.entities.find(({ definition }) => definition.id === actor)?.definition.team;
  return view.modifiers.flatMap(({ holder, damageTaken }) =>
    holder === target && damageTaken && (damageTaken.element === undefined || damageTaken.element === element) &&
      (damageTaken.attackerTeam === undefined || damageTaken.attackerTeam === attackerTeam) ? [damageTaken] : []);
}

function planToughness(state: BattleState, attack: Attack, hit: Hit, target: string): ToughnessTrace {
  const defender = entityAt(state.current(), target);
  const before = defender.toughness;
  const base = hit.toughness ?? 0;
  const maximum = defender.definition.toughness ?? 0;
  if (!Number.isFinite(base) || base < 0) throw new Error('Invalid toughness damage');
  const ratio = hit.ignoreWeakness ?? 0;
  if (ratio < 0 || ratio > 1 || !Number.isFinite(ratio)) throw new Error('Invalid weakness bypass ratio');
  const eligibility = defender.definition.weaknesses?.includes(attack.element) ? 1 : ratio;
  const efficiency = readOptional(state, attack.actor, 'break_efficiency');
  const potential = bounded(base * (1 + efficiency) * eligibility, 0, Infinity);
  const canReduce = maximum > 0 && !defender.toughnessLocked;
  const remaining = canReduce ? Math.max(0, before - potential) : before;
  const after = canReduce && potential > 0 && remaining <= Number.EPSILON * maximum * 4 ? 0 : remaining;
  return { before, after, base, potential, applied: before - after, locked: defender.toughnessLocked ?? false };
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
): { readonly detail: DamageTrace | ElationDamageTrace; readonly facts: ReturnType<BattleState['commit']>; readonly broke: boolean } {
  const view = state.view();
  const attacker = entityAt(state.current(), attack.actor);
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
  const adjustment: DamageAdjustment[] = [];
  for (const entity of view.entities) {
    const profile = entity.hp > 0 ? profiles.get(entity.definition.profile) : undefined;
    if (!profile) continue;
    for (const behavior of [profile, ...(profile.behaviors ?? [])]) {
      if (behavior.hit) adjustment.push(behavior.hit({ attack, hit, target }, view, entity.definition.id));
    }
  }
  const toughness = planToughness(state, attack, hit, target);
  const maxToughness = defender.definition.toughness ?? 0;
  const targetTerms = targetDamageTerms(view, attack.actor, target, attack.element);
  if (hit.elation && (attack.trueDamage || hit.flat !== undefined || hit.scaling)) {
    throw new Error('欢愉伤害不能同时使用真伤或普通基础伤害');
  }
  const reference = hit.scaling ? read(hit.scaling.entity ?? attack.actor, hit.scaling.stat) * hit.scaling.ratio : 0;
  const elementBoost: StatKey = `${attack.element}_dmg`;
  const request: DamageRequest = {
    kind: attack.damageKind ?? 'skill',
    base: { mode: 'evaluated', value: reference + (hit.flat ?? 0) },
    original: damageTerms(...(hit.original ?? []), ...adjustment.flatMap(entry => entry.original ?? [])),
    critical: hit.crit === false ? { mode: 'disabled' } : {
      mode: 'normal', didCrit, critRate: read(attack.actor, 'crit_rate'),
      critDamage: read(attack.actor, 'crit_dmg') + (hit.critDamage ?? 0)
        + adjustment.reduce((sum, entry) => sum + (entry.critDamage ?? 0), 0),
    },
    boosts: hit.elation ? [] :
      damageTerms(read(attack.actor, 'all_dmg'), read(attack.actor, elementBoost), hit.boosts,
        ...adjustment.map((entry) => entry.boosts)),
    effectiveWeaken: 0,
    attackerLevel: attacker.definition.level,
    defense: { ...getDefense(defense), ignores: damageTerms(hit.defenseIgnore, ...adjustment.map((entry) => entry.defenseIgnore)) },
    resistance: { base: defender.definition.resistances?.[attack.element] ?? 0,
      boosts: damageTerms(...targetTerms.map((entry) => entry.resistanceBoost)),
      reductions: damageTerms(...[...targetTerms, ...adjustment].map((entry) => entry.resistanceReduction)),
      penetrations: damageTerms(hit.penetration, ...adjustment.map((entry) => entry.penetration)) },
    vulnerabilities: damageTerms(hit.vulnerabilities, ...[...targetTerms, ...adjustment].map((entry) => entry.vulnerabilities)),
    reductions: damageTerms(...[...targetTerms, ...adjustment].map((entry) => entry.reductions)),
    toughness: maxToughness === 0 ? 'none' : toughness.before > 0 ? 'unbroken' : 'broken',
  };
  const calculation = hit.elation ? {
    kind: 'elation' as const, result: calculateElationDamage({
      kind: 'elation', element: attack.element, attackerLevel: attacker.definition.level, ...hit.elation,
      elation: read(attack.actor, 'elation_dmg'), merrymake: read(attack.actor, 'merrymake'),
      defense: request.defense, resistance: request.resistance, toughness: request.toughness,
      vulnerabilities: request.vulnerabilities ?? [], reductions: request.reductions ?? [], critical: request.critical,
    }),
  } : { kind: 'regular' as const, result: calculateDamage(attack.trueDamage ? {
    kind: 'additional', base: request.base, critical: { mode: 'disabled' }, effectiveWeaken: 0,
    attackerLevel: attacker.definition.level, defense: { base: 0 }, resistance: { base: 0 }, toughness: 'none',
  } : request) };
  const { result } = calculation;
  const facts = state.commit(damageId, (draft, publish) => {
    const event: FactInput = {
      kind: 'damage', actor: attack.actor, target, category: attack.category, amount: result.damage, damageId, attack: attackId,
    };
    publish(event);
    changeHp(draft, target, -result.damage, attack.actor, publish, 'damage', -result.damage, true, settlement === 'deferred');
    const entity = entityAt(draft, target);
    if (entity.hp <= 0) {
      const kill = attack.killEnergy;
      if (kill && defender.hp > 0 && entity.definition.team === 'enemy' && nextPhaseHp(entity) === undefined) applyEffect(draft, {
        kind: 'energy', entity: kill.recipient, source: attack.actor,
        amount: kill.baseAmount * (1 + readOptional(state, kill.recipient, 'sp_rate')),
      }, damageId, publish);
      return;
    }
    if (toughness.applied > 0) {
      putEntity(draft, { ...entity, toughness: toughness.after });
      publish({ kind: 'toughnessChanged', actor: attack.actor, target, damageId, amount: -toughness.applied });
    }
    if (hit.energyOnHit !== undefined && entity.definition.team === 'ally') {
      const recipient = entity.definition.hitEnergyToSummoner ? entity.definition.summoner : target;
      if (recipient && (entityAt(draft, recipient).definition.energyMax ?? 0) > 0) applyEffect(draft, {
        kind: 'energy', entity: recipient,
        ...(recipient === target ? {} : { source: target }),
        amount: hit.energyOnHit * (1 + readOptional(state, recipient, 'sp_rate')),
      }, damageId, publish);
    }
  });
  const updated = entityAt(state.current(), target);
  return {
    facts, broke: toughness.before > 0 && updated.toughness === 0, detail: {
      ...(attack.estimate ? { estimate: attack.estimate } : {}),
      id: damageId, ...calculation, attack: attackId, hit: hitNumber, actor: attack.actor, target, reads,
      ...(settlement === 'pendingDefeat' ? { targetPendingDefeat: true } : {}),
      hpBefore: defender.hp, hpAfter: updated.hp,
      toughnessBefore: toughness.before, toughnessAfter: updated.toughness,
      toughness: { ...toughness, after: updated.toughness, applied: toughness.before - updated.toughness },
    },
  };
}
