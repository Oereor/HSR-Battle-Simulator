import { canRecover, recoverableHp, splitLoss } from './recovery.js';
import { effectiveShield } from './shield.js';
export { recoverableHp } from './recovery.js';
import { allocatePayment } from './payment.js';
import { isActive, isLiving, isPresent, matchesAliveMask } from './lifecycle.js';
import { awaitingPhase, nextPhaseHp } from './phase.js';
import { evaluateStats } from '../stat/evaluate.js';
import type { StatFrame } from '../stat/types.js';
import { countEnemyOccupants } from './formation.js';
import { FULL_AG, Timeline } from './timeline.js';
import type {
  BattleDefinition, BattleView, Effect, EntityDefinition, EntityState, Fact, HpChange, Modifier, PendingRequest, Request, RequestStage,
} from './types.js';

export interface RequestRecord extends PendingRequest {
  readonly request: Request;
  readonly phaseRecovery?: number;
}

export interface State {
  readonly entities: Map<string, EntityState>;
  readonly modifiers: Map<string, Modifier>;
  readonly retired: Set<string>;
  readonly requests: RequestRecord[];
  readonly fieldResources: Map<string, number>;
  points: number;
  pointLimit: number;
  readonly enemyCapacity?: number;
  id: number;
  readonly timeline: Timeline;
  readonly timelineSeeds: Map<string, number>;
  cycle: number;
  wave: number;
  active?: string;
}

export type FactInput = Omit<Fact, 'id' | 'revision' | 'cause'>;
export type Publish = (fact: FactInput) => void;

export function activeRequest({ stage }: RequestRecord): boolean {
  return stage !== 'completed' && stage !== 'cancelled';
}

const requestTransitions: Readonly<Record<RequestStage, readonly RequestStage[]>> = {
  queued: ['preparing', 'cancelled'],
  preparing: ['targeting', 'executing', 'cancelled'],
  targeting: ['executing', 'cancelled'],
  executing: ['completed'],
  completed: [],
  cancelled: [],
};

export function updateRequest(state: State, id: string, stage: RequestStage): void {
  const index = state.requests.findIndex((entry) => entry.id === id);
  const current = state.requests[index];
  if (!current || !requestTransitions[current.stage].includes(stage)) throw new Error(`Invalid request transition ${id} → ${stage}`);
  state.requests[index] = { ...current, stage };
}

export function entityAt(state: State, id: string): EntityState {
  const entity = state.entities.get(id);
  if (!entity) throw new Error(`Unknown entity ${id}`);
  return entity;
}

export function alive(state: State, id: string): boolean {
  const entity = state.entities.get(id);
  return entity !== undefined && isActive(entity);
}

export function bounded(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || min > max) throw new Error('Invalid finite resource value or bounds');
  return Math.max(min, Math.min(max, value));
}

export function putEntity(state: State, entity: EntityState): void {
  state.entities.set(entity.definition.id, entity);
}

function createEntity(state: State, input: EntityDefinition, ratio: number): void {
  if (input.energyMax !== undefined && (!Number.isFinite(input.energyMax) || input.energyMax < 0))
    throw new Error('Invalid energy maximum: ' + input.id);
  const cloned = structuredClone(input);
  const zero = { mode: 'split' as const, convertible: 0, converted: 0 };
  const definition: EntityDefinition = {
    ...cloned, stats: { break_dmg: zero, break_efficiency: zero, break_boost: zero, super_break_boost: zero, merrymake: zero, elation_dmg: zero, all_dmg: zero, ...cloned.stats },
  };
  if (state.entities.has(definition.id)) throw new Error(`Duplicate entity ${definition.id}`);
  if (!Number.isFinite(definition.position ?? definition.slot)) throw new Error(`Invalid formation position for ${definition.id}`);
  if (definition.summoner && !alive(state, definition.summoner)) throw new Error(`Inactive summoner ${definition.summoner}`);
  const hp = evaluateStats([{ entity: definition.id, stats: definition.stats }])
    .read({ entity: definition.id, stat: 'hp', view: 'effective' });
  if (hp <= 0 || !Number.isFinite(ratio) || ratio < 0) throw new Error(`Invalid entity seed ${definition.id}`);
  if (!Number.isFinite(definition.toughness ?? 0) || (definition.toughness ?? 0) < 0) {
    throw new Error(`Invalid toughness for ${definition.id}`);
  }
  const initial = definition.initialToughness;
  if (initial !== undefined && (!Number.isFinite(initial) || initial <= 0 || initial > (definition.toughness ?? 0)))
    throw new Error('Invalid initial toughness for ' + definition.id);
  if (definition.team === 'ally' && (definition.toughness ?? 0) > 0) {
    throw new Error(`Ordinary toughness is only supported for enemies: ${definition.id}`);
  }
  if (definition.hpOwner !== undefined) {
    const owner = entityAt(state, definition.hpOwner);
    if (definition.phaseHp || owner.definition.hpOwner || owner.departed || owner.maxHp !== hp || owner.hp !== hp || owner.definition.team !== definition.team)
      throw new Error('Invalid shared HP source ' + definition.hpOwner);
  }
  if (definition.phaseHp?.some(health => !Number.isFinite(health) || health <= 0)) {
    throw new Error(`Invalid phase HP for ${definition.id}`);
  }
  if (definition.natural !== false) state.timelineSeeds.set(definition.id, ratio);
  putEntity(state, {
    definition, hp, maxHp: hp, lifecycle: 'alive',
    toughness: initial ?? definition.toughness ?? 0, weaknessBroken: false,
    ...(definition.toughnessLocked ? { toughnessLocked: true } : {}),
    energy: bounded(definition.initialEnergy ?? 0, 0, definition.energyMax ?? 0),
    ag: ratio * FULL_AG, turns: 0, counters: {}, ...(definition.phaseHp?.length ? { phase: 1 } : {}),
  });
}

function panel(state: State): StatFrame {
  const modifiers = [...state.modifiers.values()];
  return evaluateStats(
    [...state.entities.values()].map(({ definition }) => ({ entity: definition.id, stats: definition.stats })),
    modifiers.flatMap((modifier) => modifier.resolved ?? []),
    modifiers.flatMap((modifier) => modifier.live ?? []),
  );
}

export function removeModifier(state: State, id: string, reason: string, publish: Publish,
  depleted?: ReadonlySet<string>): void {
  const modifier = state.modifiers.get(id);
  if (!modifier) return;
  state.modifiers.delete(id);
  state.retired.add(id);
  publish({ kind: 'modifierRemoved', actor: modifier.source, target: modifier.holder, reason, modifier,
    ...(depleted?.has(id) ? { amount: -modifier.hpShield! } : {}) });
  for (const child of state.modifiers.values()) {
    if (child.parent === id) removeModifier(state, child.id, depleted?.has(child.id) ? 'shieldDepleted' : 'parentRemoved', publish, depleted);
  }
}

function absorbShields(state: State, shields: Modifier[], id: string, source: string, damage: number, publish: Publish) {
  // Freeze the hit's protection before parent cleanup can remove any participating child.
  const absorbed = Math.min(damage, effectiveShield(shields, id));
  const depleted = new Set<string>();
  shields.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  for (const shield of shields) {
    const remaining = shield.hpShield! - damage;
    if (remaining <= 0) depleted.add(shield.id);
    else state.modifiers.set(shield.id, { ...shield, hpShield: remaining });
  }
  for (const key of depleted) removeModifier(state, key, 'shieldDepleted', publish, depleted);
  for (const shield of shields) {
    const modifier = state.modifiers.get(shield.id);
    if (modifier) publish({ kind: 'modifierChanged', actor: source, target: id,
      reason: 'shieldDamaged', amount: -damage, modifier });
  }
  return absorbed;
}

export function changeHp(...args: Parameters<typeof settleHp>): number {
  return settleHp(...args).change;
}

function settleHp(state: State, id: string, amount: number, source: string, publish: Publish,
  kind: HpChange['kind'] = 'damage', requested = amount, consumeShield = kind === 'damage' || kind === 'fixedDamage',
  deferDefeat = false, excludeFromTotal = false, includeOverkill = false, attack?: string, elation = false,
  transfer?: Modifier['lethalDamageTransfer'], nonlethal = false): { change: number; absorbed: number } {
  const entity = entityAt(state, id);
  if (!isLiving(entity)) return { change: 0, absorbed: 0 };
  let absorbed = 0;
  let floor = nonlethal ? 1 : 0;
  if (amount < 0 && (kind === 'damage' || consumeShield)) {
    const shields: Modifier[] = [];
    for (const modifier of state.modifiers.values()) {
      if (modifier.holder !== id) continue;
      floor = Math.max(floor, entity.maxHp * (modifier.hpFloorRatio ?? 0));
      if (consumeShield && modifier.hpShield !== undefined) shields.push(modifier);
    }
    if (shields.length) absorbed = absorbShields(state, shields, id, source, -amount, publish);
  }
  const rawHp = entity.hp + (amount + absorbed);
  const receiver = transfer && transfer.receiver !== id ? state.entities.get(transfer.receiver) : undefined;
  const redirected = transfer && receiver && (isLiving(receiver) || receiver.lifecycle === 'depleted') && rawHp <= 0 &&
    floor === 0 ? (Math.min(entity.hp, transfer.floor) - rawHp) * transfer.multiplier : 0;
  if (redirected > 0) floor = transfer!.floor;
  const ceiling = amount > 0 ? recoverableHp(state.modifiers.values(), entity) : entity.maxHp;
  let hp = bounded(rawHp, Math.min(entity.hp, floor), ceiling);
  const container = entity.definition.hpOwner ?? id;
  let converted = 0;
  let rescue: Modifier | undefined;
  if (hp < entity.hp && (kind === 'damage' || kind === 'fixedDamage')) {
    const attacker = state.entities.get(source)?.definition;
    for (const m of state.modifiers.values()) {
      if (m.holder !== container || !m.repeatRecovery) continue;
      const bar = entityAt(state, container);
      if (m.repeatRecovery.phase === undefined ? nextPhaseHp(bar) === undefined : m.repeatRecovery.phase === bar.phase) rescue = m;
    }
    const conversion = rescue?.repeatRecovery;
    if (rescue && conversion?.originalMaxHp !== undefined) {
      const ratio = elation ? conversion.elation : conversion.normal;
      // Cap both portions proportionally. Overkill never enters the next bar.
      const available = entity.hp - floor;
      const loss = splitLoss(entity.hp - hp, available, ratio);
      converted = loss.converted;
      hp = loss.depleted ? floor : hp - converted;
      blockRecovery(state, rescue, converted / entity.maxHp, publish);
    }
    for (const m of state.modifiers.values()) {
      if (m.holder !== container || !m.damageSuppression) continue;
      const owner = state.entities.get(m.source);
      if (owner && !owner.departed && owner.hp > 0 && attacker?.team === owner.definition.team && !attacker.battleEvent) {
        const directLoss = entity.hp - hp - converted;
        blockRecovery(state, m, directLoss * m.damageSuppression.fraction / entity.maxHp, publish);
      }
    }
  }
  const lifecycle = hp > 0 ? 'alive' : 'depleted';
  putEntity(state, { ...entity, hp, lifecycle });
  for (const other of state.entities.values()) {
    if (other.lifecycle === 'departed' || other.definition.id === id ||
        (other.definition.hpOwner ?? other.definition.id) !== container) continue;
    putEntity(state, { ...other, hp, lifecycle });
    publish({ kind: 'hpChanged', actor: source, target: other.definition.id, amount: hp - other.hp,
      hp: { kind: 'synchronization', before: other.hp, after: hp, requested: hp - other.hp } });
  }
  const change = hp - entity.hp;
  const hpDetail: HpChange = { kind, before: entity.hp, after: hp + converted, requested,
    ...(absorbed > 0 ? { absorbed } : {}),
    ...(kind === 'healing' ? { overflow: requested - change } : {}) };
  if (kind === 'fixedDamage' && absorbed - change > 0) {
    publish({ kind: 'fixedDamage', ...(excludeFromTotal ? { excludeFromTotal } : {}), actor: source, target: id, amount: includeOverkill && !converted ? -requested : absorbed - change - converted, hp: hpDetail });
  }
  if (change !== 0) publish({ kind: 'hpChanged', actor: source, target: id, amount: change + converted, hp: hpDetail });
  if (redirected > 0 && receiver) {
    const receiverId = receiver.definition.id;
    if (isLiving(receiver)) changeHp(state, receiverId, -redirected, source, publish,
      'damageTransfer', -redirected, false, true);
    else publish({ kind: 'hpChanged', actor: source, target: receiverId, amount: 0,
      hp: { kind: 'damageTransfer', before: 0, after: 0, requested: -redirected } });
  }
  if (converted > 0) publish({ kind: 'hpChanged', actor: source, target: id, amount: -converted,
    hp: { kind: 'convertedLoss', before: hp + converted, after: hp, requested: -converted } });
  if (hp === 0 && rescue?.repeatRecovery && (rescue.repeatRecovery.originalMaxHp === undefined ||
      canRecover(recoverableHp(state.modifiers.values(), entity), entity.maxHp, rescue.repeatRecovery.threshold))) {
    const current = state.modifiers.get(rescue.id)!;
    const pendingAttack = rescue.repeatRecovery.interrupt ? attack ?? '' : '';
    const pending = { ...current, repeatRecovery: { ...rescue.repeatRecovery, pendingAttack } };
    state.modifiers.set(current.id, pending);
    publish({ kind: 'modifierChanged', actor: current.source, target: id, modifier: pending });
    if (!pendingAttack) finishRecovery(state, '', publish);
    return { change, absorbed };
  }
  if (hp === 0 && !deferDefeat) settleDefeat(state, id, source, publish, kind === 'summonerDeath');
  return { change, absorbed };
}

function blockRecovery(state: State, m: Modifier, delta: number, publish: Publish): void {
  const updated = { ...m, hpRecoveryBlockedRatio: Math.min(1, (m.hpRecoveryBlockedRatio ?? 0) + delta) };
  state.modifiers.set(m.id, updated);
  publish({ kind: 'modifierChanged', actor: m.source, target: m.holder, modifier: updated });
}

export function finishRecovery(state: State, attack: string, publish: Publish): void {
  for (const m of state.modifiers.values()) {
    if (m.repeatRecovery?.pendingAttack !== attack) continue;
    const entity = entityAt(state, m.holder);
    const { threshold, normal, elation, single, multiple, interrupt, originalMaxHp } = m.repeatRecovery;
    const updated = { ...m, repeatRecovery: { threshold, normal, elation, single, multiple, interrupt,
      ...(m.repeatRecovery.phase === undefined ? {} : { phase: m.repeatRecovery.phase }),
      originalMaxHp: originalMaxHp ?? entity.maxHp } };
    state.modifiers.set(m.id, updated);
    let bar = entity;
    if (originalMaxHp === undefined) {
      const factor = entity.definition.phaseHp?.length ? multiple : single;
      const stats = entity.definition.stats;
      const seed = stats.hp!;
      const hp = seed.mode === 'total' ? { ...seed, effective: seed.effective * factor } : {
        ...seed, ...(seed.white === undefined ? {} : { white: seed.white * factor }),
        convertible: seed.convertible * factor, converted: seed.converted * factor,
      };
      bar = { ...entity, definition: { ...entity.definition, stats: { ...stats, hp } }, maxHp: entity.maxHp * factor };
      putEntity(state, bar);
      bar = { ...bar, maxHp: panel(state).read({ entity: m.holder, stat: 'hp', view: 'effective' }) };
    }
    const after = recoverableHp(state.modifiers.values(), bar);
    putEntity(state, { ...bar, hp: after, lifecycle: 'alive' });
    for (const part of state.entities.values()) {
      if (part.departed || part.definition.hpOwner !== m.holder) continue;
      putEntity(state, { ...part, hp: after, lifecycle: 'alive', maxHp: bar.maxHp, definition: { ...part.definition,
        stats: { ...part.definition.stats, hp: bar.definition.stats.hp! } } });
      publish({ kind: 'hpChanged', actor: m.holder, target: part.definition.id, amount: after,
        hp: { kind: 'synchronization', before: 0, after, requested: after } });
    }
    publish({ kind: 'modifierChanged', actor: m.source, target: m.holder, modifier: updated });
    const hp = { kind: 'healing' as const, before: 0, after, requested: after, overflow: 0 };
    publish({ kind: 'hpChanged', actor: m.holder, target: m.holder, amount: after, hp });
    publish({ kind: 'healed', actor: m.holder, target: m.holder, amount: after, nominalAmount: after, hp });
  }
}

/** Returns actual shield absorption, including hits that did not change HP. */
export function applyAttackDamage(state: State, target: string, damage: number, source: string, publish: Publish,
  deferDefeat: boolean, attackView?: BattleView, attack?: string, elation = false,
  transfer?: Modifier['lethalDamageTransfer'], nonlethal = false): number {
  const wasAlive = entityAt(state, target).hp > 0;
  const { absorbed } = settleHp(state, target, -damage, source, publish, 'damage', -damage, true, true, false, false, attack, elation, transfer, nonlethal);
  if (!wasAlive || entityAt(state, target).hp > 0) return absorbed;
  if (attackView) {
    for (const m of attackView.modifiers) {
      if (m.holder !== target || !m.beforeLethalHit || !state.modifiers.has(m.id)) continue;
      for (const effect of m.beforeLethalHit(attackView, source)) applyEffect(state, effect, m.id, publish);
    }
  }
  if (!deferDefeat) settleDefeat(state, target, source, publish);
  return absorbed;
}

function healingAmount(state: State, source: string, target: string, amount: number, bonus = 0): number {
  const frame = panel(state);
  const rate = (entity: string, stat: 'heal_rate' | 'heal_taken') => entityAt(state, entity).definition.stats[stat]
    ? frame.read({ entity, stat, view: 'effective' }) : 0;
  const owner = entityAt(state, source).definition.summoner ?? source;
  const reduction = owner === target ? 0 : [...state.modifiers.values()].reduce((ratio, modifier) =>
    modifier.holder === target ? ratio + (modifier.externalHealingReduction ?? 0) : ratio, 0);
  return amount * Math.max(0, 1 + (rate(source, 'heal_rate') + bonus) + rate(target, 'heal_taken') - reduction);
}

export function settleDefeat(state: State, id: string, source: string, publish: Publish, summonerDied = false): void {
  const entity = entityAt(state, id);
  if (entity.lifecycle !== 'depleted') return;
  if ([...state.modifiers.values()].some(m => m.holder === id && m.repeatRecovery?.pendingAttack !== undefined)) return;
  const owner = entity.definition.hpOwner;
  if (owner !== undefined) {
    settleDefeat(state, owner, source, publish, summonerDied);
    return;
  }
  const rescue = !summonerDied && [...state.modifiers.values()].find(m => {
    if (m.holder !== id || !m.reviveRatio) return false;
    if (!m.sharedRevive) return true;
    const provider = state.entities.get(m.source);
    return provider && isPresent(provider) && (provider.counters[m.sharedRevive.counter] ?? 0) < m.sharedRevive.limit;
  });
  if (rescue && rescue.reviveRatio) {
    if (rescue.sharedRevive) applyEffect(state, {
      kind: 'counter', entity: rescue.source, key: rescue.sharedRevive.counter, amount: 1, max: rescue.sharedRevive.limit,
      resource: { source: rescue.source },
    }, rescue.id, publish);
    removeModifier(state, rescue.id, 'revived', publish);
    const requested = healingAmount(state, id, id, entity.maxHp * rescue.reviveRatio);
    const after = bounded(requested, 0, recoverableHp(state.modifiers.values(), entity));
    if (after > 0) {
      putEntity(state, { ...entityAt(state, id), hp: after, lifecycle: 'alive' });
      for (const part of state.entities.values()) {
        if (part.definition.hpOwner !== id || part.lifecycle !== 'depleted') continue;
        putEntity(state, { ...part, hp: after, lifecycle: 'alive' });
        publish({ kind: 'hpChanged', actor: id, target: part.definition.id, amount: after,
          hp: { kind: 'synchronization', before: 0, after, requested: after } });
      }
      const hp = { kind: 'healing' as const, before: 0, after, requested, overflow: requested - after };
      publish({ kind: 'hpChanged', actor: id, target: id, amount: after, hp });
      publish({ kind: 'healed', actor: id, target: id, amount: after, nominalAmount: requested, hp });
      return;
    }
  }
  if (!summonerDied && nextPhaseHp(entity) !== undefined) {
    putEntity(state, { ...entity, lifecycle: 'limbo' });
    for (const part of state.entities.values()) {
      if (part.definition.hpOwner === id && part.lifecycle === 'depleted')
        putEntity(state, { ...part, lifecycle: 'limbo' });
    }
    publish({ kind: 'phaseDepleted', actor: source, target: id });
    return;
  }
  const defeated = { ...entity, lifecycle: 'dead' as const };
  delete defeated.temporaryDepartures;
  putEntity(state, defeated);
  for (const part of state.entities.values()) {
    if (part.definition.hpOwner === id) departEntity(state, part.definition.id, 'containerDefeated', publish);
  }
  const held = [...state.modifiers.values()].filter(m => m.holder === id);
  const dotSources = [...new Set(held.filter(m => m.dot).map(m => m.source))];
  const holderModifiers = held.filter(m => m.rememberOnDeath).map(({ key, holder, source }) => ({ key, holder, source }));
  publish({ kind: 'entityDied', actor: source, target: id, ...(dotSources.length ? { dotSources } : {}),
    ...(holderModifiers.length ? { holderModifiers } : {}), ...(summonerDied ? { reason: 'summonerDied' } : {}) });
  for (const modifier of state.modifiers.values()) {
    if (modifier.holder === id) removeModifier(state, modifier.id, 'holderDied', publish);
  }
  for (const child of state.entities.values()) {
    if (child.definition.summoner === id && child.lifecycle !== 'dead' && child.lifecycle !== 'departed') {
      if (child.definition.battleEvent) {
        departEntity(state, child.definition.id, 'summonerDied', publish);
        continue;
      }
      if (child.lifecycle === 'limbo') departEntity(state, child.definition.id, 'summonerDied', publish);
      else if (isLiving(child)) changeHp(state, child.definition.id, -child.hp, child.definition.id, publish, 'summonerDeath');
    }
  }
}

export function enterPhase(state: State, id: string, publish: Publish): number {
  const entity = entityAt(state, id);
  const hp = nextPhaseHp(entity);
  if (entity.lifecycle !== 'limbo' || entity.definition.hpOwner || hp === undefined) throw new Error(`Unavailable phase for ${id}`);
  for (const modifier of state.modifiers.values()) {
    if (modifier.holder === id && (modifier.repeatRecovery?.phase !== undefined && modifier.repeatRecovery.phase === entity.phase ||
      modifier.dispellable !== false && (modifier.breakEffect || modifier.blocksAction || modifier.values?.debuff === 1))) {
      removeModifier(state, modifier.id, 'phaseTransition', publish);
    }
  }
  for (const m of state.modifiers.values()) {
    if (m.holder !== id || !m.damageSuppression) continue;
    const updated = { ...m, hpRecoveryBlockedRatio: Math.min(m.hpRecoveryBlockedRatio ?? 0, m.damageSuppression.carryLimit) };
    state.modifiers.set(m.id, updated);
    publish({ kind: 'modifierChanged', actor: m.source, target: id, modifier: updated });
  }
  const phase = (entity.phase ?? 1) + 1;
  const definition = { ...entity.definition, stats: {
    ...entity.definition.stats, hp: { mode: 'split' as const, white: hp, convertible: hp, converted: 0 },
  } };
  const next = {
    ...entity, definition, phase, hp, lifecycle: 'alive' as const, maxHp: hp, toughness: definition.toughness ?? 0, weaknessBroken: false,
  };
  if ([...state.modifiers.values()].some(m => m.holder === id && m.damageSuppression)) {
    next.hp = recoverableHp(state.modifiers.values(), next);
  }
  delete next.extraToughness;
  putEntity(state, next);
  if (definition.natural !== false) state.timelineSeeds.set(id, definition.phaseEntryAgRatio ?? 1);
  for (const part of state.entities.values()) {
    if (part.definition.hpOwner !== id || part.lifecycle !== 'limbo') continue;
    const receiver = part.definition.id;
    for (const m of state.modifiers.values()) {
      if (m.holder === receiver && m.dispellable !== false && (m.breakEffect || m.blocksAction || m.values?.debuff === 1))
        removeModifier(state, m.id, 'phaseTransition', publish);
    }
    const receiverState = { ...part, hp: next.hp, maxHp: hp, phase, lifecycle: 'alive' as const,
      weaknessBroken: false, toughness: part.definition.toughness ?? 0,
      definition: { ...part.definition, stats: { ...part.definition.stats, hp: definition.stats.hp! } } };
    delete receiverState.extraToughness;
    putEntity(state, receiverState);
    if (part.definition.natural !== false) state.timelineSeeds.set(receiver, part.definition.phaseEntryAgRatio ?? 1);
  }
  publish({ kind: 'phaseStarted', target: id, amount: phase });
  return phase;
}

function departEntity(state: State, id: string, reason: string, publish: Publish): void {
  const entity = entityAt(state, id);
  if (entity.lifecycle === 'departed') return;
  const departed = { ...entity, hp: 0, lifecycle: 'departed' as const, departed: true };
  delete departed.temporaryDepartures;
  putEntity(state, departed);
  publish({ kind: 'entityDeparted', target: id, reason });
  for (const modifier of state.modifiers.values()) {
    if (modifier.holder === id) removeModifier(state, modifier.id, 'holderDeparted', publish);
  }
  for (const child of state.entities.values()) {
    if (child.definition.hpOwner === id) departEntity(state, child.definition.id, 'containerDeparted', publish);
    else if (child.definition.summoner === id && child.lifecycle !== 'departed')
      departEntity(state, child.definition.id, 'summonerDeparted', publish);
  }
}

function setTemporaryDeparture(state: State, id: string, key: string, absent: boolean, publish: Publish): void {
  if (!key.trim()) throw new Error('Temporary departure requires a source key');
  const entity = entityAt(state, id);
  const before = entity.temporaryDepartures ?? [];
  if (absent) {
    if (!isLiving(entity) || before.includes(key)) return;
    putEntity(state, { ...entity, temporaryDepartures: [...before, key] });
    if (before.length === 0) publish({ kind: 'entityTemporarilyDeparted', target: id, reason: key });
    return;
  }
  if (!before.includes(key)) return;
  const remaining = before.filter(value => value !== key);
  if (remaining.length === 0) {
    const present = { ...entity };
    delete present.temporaryDepartures;
    putEntity(state, present);
    publish({ kind: 'entityReturned', target: id, reason: key });
  } else putEntity(state, { ...entity, temporaryDepartures: remaining });
}

function validateEnemyCapacity({ enemyCapacity, entities }: State): void {
  if (enemyCapacity === undefined) return;
  const occupied = countEnemyOccupants(entities.values());
  if (occupied > enemyCapacity) throw new Error(`Enemy formation capacity exceeded: ${occupied} / ${enemyCapacity}`);
}

export function enqueueRequest(state: State, request: Request, cause: string, publish: Publish,
  context?: Fact['context'], phaseRecovery?: number): void {
  entityAt(state, request.actor);
  if (request.dedupeKey !== undefined && state.requests.some(entry =>
    activeRequest(entry) && entry.actor === request.actor && entry.dedupeKey === request.dedupeKey)) return;
  const sequence = ++state.id;
  const id = `request:${sequence}`;
  state.requests.push({
    ...(request.dedupeKey === undefined ? {} : { dedupeKey: request.dedupeKey }),
    id, sequence, kind: request.kind, actor: request.actor, label: request.label, cause, request,
    ...(context ? { context } : {}), ...(phaseRecovery === undefined ? {} : { phaseRecovery }),
    stage: 'queued', phase: request.phase ?? 'open',
    priority: phaseRecovery !== undefined ? 'phaseChange' : request.priority ?? (request.kind === 'followUp' ? 'reaction' : 'standard'),
  });
  publish({ kind: 'requestEnqueued', actor: request.actor, request: id });
}

export function canRecoverPhase(entity: EntityState, entry: RequestRecord): boolean {
  return entry.phaseRecovery === (entity.phase ?? 1) && awaitingPhase(entity, entity);
}

export class BattleState {
  private state: State;
  private frame: StatFrame;
  private version = 0;
  private factId = 0;

  constructor(definition: BattleDefinition) {
    if (!Number.isSafeInteger(definition.pointLimit) || !Number.isSafeInteger(definition.points) ||
      definition.points < 0 || definition.points > definition.pointLimit) throw new Error('Invalid initial skill points');
    const { enemyCapacity } = definition;
    if (enemyCapacity !== undefined && (!Number.isSafeInteger(enemyCapacity) || enemyCapacity < 0)) {
      throw new Error('Invalid enemy formation capacity');
    }
    this.state = {
      ...(enemyCapacity === undefined ? {} : { enemyCapacity }),
      entities: new Map(), modifiers: new Map(), retired: new Set(), requests: [], fieldResources: new Map(), id: 0,
      timeline: new Timeline(definition.stageTiming), timelineSeeds: new Map(), cycle: 0, wave: 1,
      points: definition.points, pointLimit: definition.pointLimit,
    };
    for (const entity of definition.entities) createEntity(this.state, entity, entity.initialAgRatio ?? 1);
    validateEnemyCapacity(this.state);
    this.frame = panel(this.state);
    this.syncTimeline(this.state, this.frame);
  }

  current(): State {
    return this.state;
  }

  view(): BattleView {
    const state = this.state;
    const frame = this.frame;
    const phase = [...state.entities.values()].find(entity => entity.phase !== undefined && !entity.departed)?.phase;
    const obscured = new Set([...state.modifiers.values()].filter(modifier => modifier.unselectable).map(modifier => modifier.holder));
    return {
      ...(state.enemyCapacity === undefined ? {} : { enemyCapacity: state.enemyCapacity }),
      revision: this.version, av: state.timeline.av, cycle: state.cycle, wave: state.wave,
      ...(phase === undefined ? {} : { phase }), points: state.points, pointLimit: state.pointLimit,
      ...(state.fieldResources.size === 0 ? {} : { fieldResources: Object.fromEntries(state.fieldResources) }),
      ...(state.active === undefined ? {} : { active: state.active }),
      entities: [...state.entities.values()].map(entity =>
        obscured.has(entity.definition.id) ? { ...entity, unselectable: true } : entity),
      modifiers: [...state.modifiers.values()],
      requests: state.requests.filter(activeRequest)
        .map(({ id, kind, actor, label, cause, sequence, stage, phase, priority, context, request }) =>
          ({ id, kind, actor, label, cause, sequence, stage, phase, priority,
            ...(request.dedupeKey === undefined ? {} : { dedupeKey: request.dedupeKey }), ...(request.skill ? { skill: request.skill } : {}), ...(context ? { context } : {}) })),
      stat: (entity, stat, view = 'effective') => frame.read({ entity, stat, view }),
      explain: (ref) => frame.explain(ref),
    };
  }

  commit(cause: string, operation: (draft: State, publish: Publish) => void, context: Fact['context'] = {}): readonly Fact[] {
    const draft: State = {
      ...this.state,
      entities: new Map(this.state.entities), modifiers: new Map(this.state.modifiers),
      retired: new Set(this.state.retired), requests: [...this.state.requests], fieldResources: new Map(this.state.fieldResources),
      timeline: this.state.timeline.clone(),
      timelineSeeds: new Map(),
    };
    const facts: FactInput[] = [];
    const publish: Publish = (fact) => facts.push({ ...fact, context: fact.context ?? context });
    operation(draft, publish);
    validateEnemyCapacity(draft);
    const frame = panel(draft);
    for (const [id, entity] of draft.entities) {
      const maxHp = frame.read({ entity: id, stat: 'hp', view: 'effective' });
      if (maxHp <= 0) throw new Error(`Invalid max HP for ${id}`);
      if (maxHp !== entity.maxHp) {
        const hp = (entity.hp / entity.maxHp) * maxHp;
        putEntity(draft, { ...entity, hp, maxHp });
        if (hp !== entity.hp) publish({ kind: 'hpChanged', target: id, amount: hp - entity.hp, reason: 'maxHpChanged',
          hp: { kind: 'maxHp', before: entity.hp, after: hp, requested: hp - entity.hp } });
      }
    }
    this.syncTimeline(draft, frame);
    this.state = draft;
    this.frame = frame;
    const revision = ++this.version;
    return facts.map((fact) => ({ ...fact, cause, revision, id: `event:${++this.factId}` }));
  }

  private syncTimeline(state: State, frame: StatFrame): void {
    const speeds = new Map<string, number>();
    const muted = new Set([...state.modifiers.values()]
      .filter(modifier => modifier.blocksNaturalAction).map(modifier => modifier.holder));
    for (const [id, entity] of state.entities) {
      if (entity.temporaryDepartures) muted.add(id);
      if (entity.definition.natural === false || (!isLiving(entity) &&
          ![...state.modifiers.values()].some(m => m.holder === id && m.repeatRecovery?.pendingAttack !== undefined))) continue;
      const required = entity.definition.naturalActionResource;
      if (required !== undefined && (state.fieldResources.get(required) ?? 0) <= 0 &&
          !(muted.has(id) && state.timeline.gauge(id) !== undefined)) continue;
      const speed = frame.read({ entity: id, stat: 'spd', view: 'effective' });
      if (!Number.isFinite(speed) || speed <= 0) throw new Error(`Invalid speed for ${id}`);
      speeds.set(id, speed);
      const ratio = state.timelineSeeds.get(id);
      if (ratio !== undefined) state.timeline.add(id, ratio, speed, true, entity.definition.actionFollower);
      else if (required !== undefined && state.timeline.gauge(id) === undefined) state.timeline.add(id, 1, speed);
    }
    // A follower can precede its owner in the formation, including on phase entry.
    for (const [id, unit] of state.entities) {
      if (unit.definition.natural === false && isLiving(unit) && state.timeline.isFollower(id))
        speeds.set(id, frame.read({ entity: id, stat: 'spd', view: 'effective' }));
    }
    state.timelineSeeds.clear();
    state.timeline.reconcile(speeds, muted);
    for (const [id, entity] of state.entities) {
      const ag = state.timeline.gauge(id);
      if (ag !== undefined && ag !== entity.ag) putEntity(state, { ...entity, ag });
    }
  }

  effects(cause: string, effects: readonly Effect[], context?: Fact['context'], deferDamage = false): readonly Fact[] {
    return this.commit(cause, (draft, publish) => {
      for (const effect of effects) applyEffect(draft, effect, cause, publish, context, deferDamage);
    }, context);
  }
}

export function consumeModifierTurn(draft: State, modifier: Modifier, publish: Publish): void {
  const life = modifier.lifetime;
  if (!life) return;
  if (life.turns === 1) removeModifier(draft, modifier.id, 'expired', publish);
  else {
    const updated = { ...modifier, lifetime: { ...life, turns: life.turns - 1 } };
    draft.modifiers.set(modifier.id, updated);
    publish({ kind: 'modifierChanged', target: updated.holder, modifier: updated, reason: 'turnElapsed' });
  }
}

export function applyEffect(state: State, effect: Effect, cause: string, publish: Publish, context?: Fact['context'], deferDamage = false): void {
  switch (effect.kind) {
    case 'substituteTurn': {
      const clock = entityAt(state, effect.entity);
      if (clock.definition.natural !== false) throw new Error('自然回合单位不能推进补偿时钟');
      if (!alive(state, effect.entity)) return;
      const turn = (clock.substituteTurns ?? 0) + 1;
      putEntity(state, { ...clock, substituteTurns: turn });
      for (const modifier of state.modifiers.values()) {
        const life = modifier.lifetime;
        if (life?.entity !== effect.entity || (life.firstTurn ?? 0) > turn) continue;
        consumeModifierTurn(state, modifier, publish);
      }
      return;
    }
    case 'unsupported':
      throw new Error(effect.reason);
    case 'points': {
      if (!Number.isSafeInteger(effect.amount)) throw new Error('Skill points require integer changes');
      if (effect.substitute) {
        if (!effect.actor) throw new Error('Missing payment actor');
        const actor = entityAt(state, effect.actor);
        const payment = allocatePayment(actor, state.points, -effect.amount, effect.substitute);
        if (!payment) throw new Error('Invalid or insufficient skill point payment');
        const { key, ordinary, substituted, sequence } = payment;
        state.points -= ordinary;
        putEntity(state, { ...actor, paymentSequence: sequence });
        if (substituted) applyEffect(state, { kind: 'counter', key, amount: -substituted,
          entity: effect.actor, resource: { source: effect.actor } }, cause, publish, context);
        publish({ kind: 'pointsSpent', actor: effect.actor, amount: -effect.amount, payment });
        return;
      }
      const before = state.points;
      if (before + effect.amount < 0) throw new Error('Insufficient skill points');
      state.points = bounded(before + effect.amount, 0, state.pointLimit);
      const amount = state.points - before;
      if (amount !== 0) publish({
        kind: amount < 0 ? 'pointsSpent' : 'pointsGained', amount: Math.abs(amount),
        ...(effect.actor === undefined ? {} : { actor: effect.actor }),
      });
      return;
    }
    case 'pointLimit':
      if (!Number.isSafeInteger(effect.amount) || effect.amount < 0) throw new Error('Invalid skill point limit');
      state.pointLimit = effect.amount;
      state.points = Math.min(state.points, state.pointLimit);
      return;
    case 'skillTargeting': {
      const { actor, selection } = effect;
      publish({ kind: 'skillTargetsResolved', actor, skillTargeting: selection });
      return;
    }
    case 'associateAction': {
      const entity = entityAt(state, effect.entity);
      const { actionAssociation: previous, ...unit } = entity;
      const current = effect.partner ?? undefined;
      if (current === previous) return;
      if (current !== undefined) {
        const partner = entityAt(state, current);
        if (current === effect.entity || !isLiving(entity) || !isLiving(partner)) {
          throw new Error('Invalid action association for ' + effect.entity);
        }
      }
      const next = current === undefined ? {} : { actionAssociation: current };
      putEntity(state, { ...unit, ...next });
      publish({ kind: 'actionAssociationChanged', target: effect.entity, actionAssociation: {
        ...(previous === undefined ? {} : { previous }), ...(current === undefined ? {} : { current }),
      } });
      return;
    }
    case 'energy': {
      const entity = entityAt(state, effect.entity);
      if (!isActive(entity)) return;
      const capacity = entity.definition.energyMax ?? 0;
      const energy = bounded(entity.energy + effect.amount, 0, capacity);
      const actual = energy - entity.energy;
      const overflow = Math.max(0, entity.energy + effect.amount - energy);
      putEntity(state, { ...entity, energy });
      if (entity.definition.trackEnergyOverflow && overflow > 0 && (capacity > 0 || !effect.gain?.recovery)) publish({
        kind: 'energyOverflow', target: effect.entity, amount: overflow,
        ...(effect.gain ? { gain: effect.gain } : {}),
        ...(effect.source === undefined ? {} : { actor: effect.source }),
      });
      if (actual !== 0) publish({
        kind: 'energyChanged', ...(effect.gain ? { gain: effect.gain } : {}), target: effect.entity, amount: actual,
        ...(effect.source === undefined ? {} : { actor: effect.source }),
      });
      if (effect.gain?.recovery) publish({
        kind: 'energyRecovery', target: effect.gain.affected, gain: effect.gain,
        energyRecovery: capacity > 0 ? { owner: effect.entity, actual, overflow } : { actual: 0, overflow: 0 },
        ...(effect.source === undefined ? {} : { actor: effect.source }),
      });
      return;
    }
    case 'fieldResource': {
      const before = state.fieldResources.get(effect.key) ?? 0;
      const requested = before + effect.amount;
      const floor = effect.floor ?? 0;
      if (!Number.isFinite(floor) || floor < 0) throw new Error('Invalid field resource floor');
      const after = bounded(requested, floor, Infinity);
      state.fieldResources.set(effect.key, after);
      publish({ kind: 'resourceChanged', ...(effect.source ? { actor: effect.source } : {}),
        amount: after - before, resource: { key: effect.key, before, after, requested, ...(effect.reason ? { reason: effect.reason } : {}) } });
      return;
    }
    case 'clearCounter': {
      const entity = entityAt(state, effect.entity);
      const counters = { ...entity.counters };
      delete counters[effect.key];
      putEntity(state, { ...entity, counters });
      return;
    }
    case 'counter': {
      const entity = entityAt(state, effect.entity);
      const before = entity.counters[effect.key] ?? effect.initial ?? 0;
      const requested = (effect.set ? 0 : before) + effect.amount;
      const next = bounded(requested, effect.min ?? 0, effect.max ?? Infinity);
      putEntity(state, { ...entity, counters: { ...entity.counters, [effect.key]: next } });
      if (effect.resource) publish({ kind: 'resourceChanged', target: effect.entity, amount: next - before,
        ...(effect.resource.source ? { actor: effect.resource.source } : {}),
        resource: { key: effect.key, before, after: next, requested } });
      return;
    }
    case 'heal': {
      if (!Number.isFinite(effect.amount) || effect.amount < 0) throw new Error('Invalid healing');
      if (!alive(state, effect.target)) return;
      const before = entityAt(state, effect.target).hp;
      const requested = effect.scaling === 'base'
        ? healingAmount(state, effect.source, effect.target, effect.amount, effect.bonus) : effect.amount;
      const amount = changeHp(state, effect.target, requested, effect.source, publish, 'healing');
      publish({ kind: 'healed', actor: effect.source, target: effect.target, amount, nominalAmount: requested,
        ...(effect.effectSource === undefined ? {} : { effectSource: effect.effectSource }),
        hp: { kind: 'healing', before, after: before + amount, requested, overflow: requested - amount } });
      return;
    }
    case 'loseHp': {
      if (!Number.isFinite(effect.amount) || effect.amount < 0) throw new Error('Invalid HP loss');
      const hp = entityAt(state, effect.target).hp;
      const loss = Math.min(effect.amount, Math.max(0, hp - (effect.floor ?? 0)));
      changeHp(state, effect.target, -loss, effect.source, publish, 'cost', -effect.amount, effect.consumeShield);
      return;
    }
    case 'fixedDamage':
      if (!Number.isFinite(effect.amount) || effect.amount < 0) throw new Error('Invalid fixed damage');
      if (entityAt(state, effect.target).lifecycle === 'departed') return;
      if (effect.includeOverkill && entityAt(state, effect.target).hp === 0) {
        const holder = entityAt(state, effect.target).definition.hpOwner ?? effect.target;
        if ([...state.modifiers.values()].some(m => m.holder === holder && m.repeatRecovery)) return;
        publish({ kind: 'fixedDamage', actor: effect.source, target: effect.target, amount: effect.amount,
          hp: { kind: 'fixedDamage', before: 0, after: 0, requested: -effect.amount },
          ...(effect.element === undefined ? {} : { element: effect.element }) });
        return;
      }
      const { element } = effect;
      const emit: Publish = element === undefined ? publish : event => publish(event.kind === 'fixedDamage'
        ? { ...event, element } : event);
      changeHp(state, effect.target, -effect.amount, effect.source, emit, 'fixedDamage', -effect.amount, true, deferDamage,
        effect.excludeFromTotal, effect.includeOverkill);
      return;
    case 'adjustHp': {
      const emit: Publish = event => {
        if (effect.includeInTotal && event.hp?.kind === 'adjustment' && event.kind === 'hpChanged')
          publish({ ...event, hp: { ...event.hp, includeInTotal: true } });
        else publish(event);
      };
      changeHp(state, effect.target, effect.amount, effect.source, emit, 'adjustment', effect.amount, false, deferDamage);
      return;
    }
    case 'syncHp': {
      if (!alive(state, effect.source) || !alive(state, effect.target)) return;
      const source = entityAt(state, effect.source);
      const target = entityAt(state, effect.target);
      const hp = target.maxHp * (source.hp / source.maxHp);
      if (hp !== target.hp) changeHp(state, effect.target, hp - target.hp, effect.source, publish, 'synchronization');
      return;
    }
    case 'modifier': {
      const modifier = effect.modifier;
      const recipient = entityAt(state, modifier.holder);
      if (!matchesAliveMask(recipient, effect.targetMask ?? 'alive'))
        throw new Error(`Inactive modifier holder ${modifier.holder}`);
      if (modifier.reviveRatio !== undefined && (!(modifier.reviveRatio > 0) || modifier.reviveRatio > 1))
        throw new Error('Invalid revive ratio');
      if (modifier.hpFloorRatio !== undefined && (!Number.isFinite(modifier.hpFloorRatio) || modifier.hpFloorRatio < 0 || modifier.hpFloorRatio > 1)) {
        throw new Error(`Invalid HP floor for ${modifier.id}`);
      }
      const transfer = modifier.lethalDamageTransfer;
      if (transfer && (!state.entities.has(transfer.receiver) || transfer.receiver === modifier.holder
          || !Number.isFinite(transfer.floor) || transfer.floor <= 0
          || !Number.isFinite(transfer.multiplier) || transfer.multiplier <= 0)) {
        throw new Error(`Invalid lethal damage transfer for ${modifier.id}`);
      }
      const recovery = modifier.repeatRecovery;
      if (recovery && (recipient.definition.hpOwner || recovery.pendingAttack !== undefined || recovery.originalMaxHp !== undefined ||
          recovery.phase !== undefined && (!Number.isSafeInteger(recovery.phase) || recovery.phase < 1) ||
          ![recovery.single, recovery.multiple].every(n => Number.isFinite(n) && n > 0) ||
          ![recovery.threshold, recovery.normal, recovery.elation].every(n => Number.isFinite(n) && n >= 0) ||
          recovery.threshold > 1 || [...state.modifiers.values()].some(m =>
            m.holder === modifier.holder && m.id !== modifier.id && m.repeatRecovery))) {
        throw new Error('Invalid repeat recovery');
      }
      const suppression = modifier.damageSuppression;
      if (suppression && ![suppression.fraction, suppression.carryLimit].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) {
        throw new Error('Invalid damage suppression');
      }
      const blocked = modifier.hpRecoveryBlockedRatio;
      if (blocked !== undefined && (!Number.isFinite(blocked) || blocked < 0 || blocked > 1)) {
        throw new Error(`Invalid HP recovery limit for ${modifier.id}`);
      }
      if (modifier.hpShield !== undefined && (!Number.isFinite(modifier.hpShield) || modifier.hpShield <= 0)) {
        throw new Error(`Invalid HP shield for ${modifier.id}`);
      }
      const cap = effect.shieldStackCap;
      if (cap !== undefined && (modifier.hpShield === undefined || !Number.isFinite(cap) || cap <= 0)) {
        throw new Error(`Invalid HP shield cap for ${modifier.id}`);
      }
      if (modifier.values?.debuff === 1 && entityAt(state, modifier.holder).definition.immuneToDebuffs) return;
      if ((modifier.blocksAction || modifier.values?.control === 1) &&
          (entityAt(state, modifier.holder).definition.immuneToControl ||
            [...state.modifiers.values()].some(item => item.holder === modifier.holder && item.immuneToControl))) return;
      if (state.retired.has(modifier.id)) throw new Error(`Removed modifier ID cannot be reused: ${modifier.id}`);
      const previous = state.modifiers.get(modifier.id);
      if (previous && (previous.holder !== modifier.holder || previous.key !== modifier.key || previous.source !== modifier.source)) {
        throw new Error(`Inconsistent modifier identity ${modifier.id}`);
      }
      if (modifier.parent && !state.modifiers.has(modifier.parent)) throw new Error(`Missing parent modifier ${modifier.parent}`);
      let record = modifier;
      if (modifier.lifetime) {
        const lifetime = modifier.lifetime;
        if (!Number.isSafeInteger(lifetime.turns) || lifetime.turns < 1) throw new Error(`Invalid lifetime ${modifier.id}`);
        const entity = entityAt(state, lifetime.entity);
        record = { ...modifier, lifetime: {
          ...lifetime, firstTurn: lifetime.firstTurn ?? previous?.lifetime?.firstTurn ?? (entity.substituteTurns ?? entity.turns) + 1,
        } };
      }
      const rule = modifier.stacking;
      if (previous && previous.stacking?.group !== rule?.group) {
        throw new Error(`Inconsistent stacking identity ${modifier.id}`);
      }
      if (rule?.policy === 'replace') {
        for (const other of state.modifiers.values()) {
          if (other.id === modifier.id || other.holder !== modifier.holder || other.stacking?.group !== rule.group) continue;
          removeModifier(state, other.id, 'replaced', publish);
        }
        if (modifier.parent && !state.modifiers.has(modifier.parent)) throw new Error(`Replaced parent ${modifier.parent}`);
      }
      if (cap !== undefined && modifier.hpShield !== undefined) {
        record = { ...record, hpShield: Math.min(cap, (previous?.hpShield ?? 0) + modifier.hpShield) };
      }
      state.modifiers.set(modifier.id, record);
      publish({ kind: previous ? 'modifierChanged' : 'modifierAdded', actor: modifier.source, target: modifier.holder, modifier: record });
      if (blocked !== undefined) {
        const holder = entityAt(state, modifier.holder);
        const cap = recoverableHp(state.modifiers.values(), holder);
        if (holder.hp > cap) changeHp(state, modifier.holder, cap - holder.hp, modifier.source, publish, 'recoveryLimit');
      }
      return;
    }
    case 'removeModifier':
      removeModifier(state, effect.id, effect.reason, publish);
      return;
    case 'advanceBatch':
    case 'setActionReady':
    case 'breakDelay':
    case 'thawAdvance': {
      const batch = `advanceBatch:${++state.id}`;
      const active = (id: string) => alive(state, id);
      const temporarilyDeparted = 'includeTemporarilyDeparted' in effect && effect.includeTemporarilyDeparted ? (id: string) => {
        const target = state.entities.get(id);
        return target?.temporaryDepartures !== undefined && isLiving(target);
      } : undefined;
      for (const { entity } of effect.targets) {
        entityAt(state, entity);
        const ratio = state.timelineSeeds.get(entity);
        if (ratio !== undefined && (active(entity) || temporarilyDeparted?.(entity))) {
          state.timeline.add(entity, ratio, panel(state).read({ entity, stat: 'spd', view: 'effective' }),
            true, entityAt(state, entity).definition.actionFollower);
          state.timelineSeeds.delete(entity);
        }
      }
      const applied = state.timeline.adjust(effect, active, temporarilyDeparted);
      for (const { entity, action, amount } of applied) {
        publish({ kind: 'timelineAdjusted', target: entity, action, amount, batch, reason: effect.kind === 'breakDelay' ? effect.reason : effect.kind });
        if (amount !== 0) publish({ kind: 'agChanged', target: entity, action, amount, batch });
      }
      return;
    }
    case 'depart':
      departEntity(state, effect.entity, effect.reason, publish);
      return;
    case 'temporarilyDepart':
    case 'returnToBattle':
      setTemporaryDeparture(state, effect.entity, effect.key, effect.kind === 'temporarilyDepart', publish);
      return;
    case 'extraToughness': {
      const entity = entityAt(state, effect.entity);
      const layer = effect.layer;
      if (!entity.definition.toughness || !entity.hp || entity.departed) throw new Error('无效额外韧性目标');
      const updated = { ...entity };
      if (layer) {
        if (!Number.isFinite(layer.maximum) || layer.maximum <= 0 || !Number.isFinite(layer.remaining) ||
            layer.remaining < 0 || layer.remaining > layer.maximum) throw new Error('无效额外韧性');
        entityAt(state, layer.source);
        updated.extraToughness = { ...layer };
      } else delete updated.extraToughness;
      putEntity(state, updated);
      return;
    }
    case 'restoreToughness': {
      const unit = entityAt(state, effect.entity);
      const toughness = unit.definition.toughness ?? 0;
      if (unit.hp > 0 && unit.weaknessBroken && toughness > 0) {
        putEntity(state, { ...unit, toughness, weaknessBroken: false });
        publish({ kind: 'toughnessChanged', target: effect.entity, amount: toughness - unit.toughness, reason: 'restored' });
      }
      return;
    }
    case 'lockToughness': {
      const entity = entityAt(state, effect.entity);
      if (entity.hp > 0) putEntity(state, { ...entity, toughnessLocked: effect.locked });
      return;
    }
    case 'depleteToughness': {
      const entity = entityAt(state, effect.entity);
      if (entity.hp > 0 && entity.toughness > 0) {
        putEntity(state, { ...entity, toughness: 0, weaknessBroken: true });
        publish({ kind: 'toughnessChanged', actor: effect.source, target: effect.entity,
          amount: -entity.toughness, reason: 'forcedDepletion' });
      }
      return;
    }
    case 'spawn':
      createEntity(state, effect.entity, effect.ratio ?? effect.entity.initialAgRatio ?? 1);
      publish({ kind: 'entitySpawned', target: effect.entity.id });
      return;
    case 'enqueue': {
      const original = effect.request;
      // Independent actions cannot inherit the attack boundary of a compound member.
      const defer = context?.compound && typeof original.phase === 'object' &&
        (original.kind !== 'ability' || original.skill !== undefined);
      const request = defer ? { ...original, phase: 'open' as const } : original;
      enqueueRequest(state, request, cause, publish, context);
      return;
    }
    case 'cancelRequest': {
      const current = state.requests.find(({ id }) => id === effect.id);
      if (!current || !activeRequest(current) || current.stage === 'executing') return;
      if (canRecoverPhase(entityAt(state, current.actor), current)) return;
      updateRequest(state, current.id, 'cancelled');
      publish({ kind: 'requestCancelled', actor: current.actor, request: current.id, reason: effect.reason });
      for (const cleanup of current.request.onCancel ?? []) applyEffect(state, cleanup, current.id, publish, context);
      return;
    }
  }
}
