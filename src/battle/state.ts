import { evaluateStats } from '../stat/evaluate.js';
import type { StatFrame } from '../stat/types.js';
import { countEnemyOccupants } from './formation.js';
import { FULL_AG, Timeline } from './timeline.js';
import type {
  BattleDefinition, BattleView, Effect, EntityDefinition, EntityState, Fact, Modifier, PendingRequest, Request, RequestStage,
} from './types.js';

export interface RequestRecord extends PendingRequest {
  readonly request: Request;
}

export interface State {
  readonly entities: Map<string, EntityState>;
  readonly modifiers: Map<string, Modifier>;
  readonly retired: Set<string>;
  readonly requests: RequestRecord[];
  points: number;
  pointLimit: number;
  readonly enemyCapacity?: number;
  id: number;
  readonly timeline: Timeline;
  readonly timelineSeeds: Map<string, number>;
  cycle: number;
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
  return entity !== undefined && entity.hp > 0 && !entity.departed;
}

export function bounded(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || min > max) throw new Error('Invalid finite resource value or bounds');
  return Math.max(min, Math.min(max, value));
}

export function putEntity(state: State, entity: EntityState): void {
  state.entities.set(entity.definition.id, entity);
}

function createEntity(state: State, input: EntityDefinition, ratio: number): void {
  const cloned = structuredClone(input);
  const zero = { mode: 'split' as const, convertible: 0, converted: 0 };
  const definition: EntityDefinition = {
    ...cloned, stats: { break_dmg: zero, break_efficiency: zero, ...cloned.stats },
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
  if (definition.team === 'ally' && (definition.toughness ?? 0) > 0) {
    throw new Error(`Ordinary toughness is only supported for enemies: ${definition.id}`);
  }
  if (definition.natural !== false) state.timelineSeeds.set(definition.id, ratio);
  putEntity(state, {
    definition, hp, maxHp: hp,
    toughness: definition.toughness ?? 0,
    ...(definition.toughnessLocked ? { toughnessLocked: true } : {}),
    energy: bounded(definition.initialEnergy ?? 0, 0, definition.energyMax ?? 0),
    ag: ratio * FULL_AG, turns: 0, counters: {},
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

export function removeModifier(state: State, id: string, reason: string, publish: Publish): void {
  const modifier = state.modifiers.get(id);
  if (!modifier) return;
  state.modifiers.delete(id);
  state.retired.add(id);
  publish({ kind: 'modifierRemoved', actor: modifier.source, target: modifier.holder, reason, modifier });
  for (const child of state.modifiers.values()) {
    if (child.parent === id) removeModifier(state, child.id, 'parentRemoved', publish);
  }
}

export function changeHp(state: State, id: string, amount: number, source: string, publish: Publish, reason?: string): number {
  const entity = entityAt(state, id);
  if (entity.hp <= 0) return 0;
  const hp = bounded(entity.hp + amount, 0, entity.maxHp);
  putEntity(state, { ...entity, hp });
  if (hp !== entity.hp) publish({ kind: 'hpChanged', actor: source, target: id, amount: hp - entity.hp });
  if (hp === 0) {
    publish({ kind: 'entityDied', actor: source, target: id, ...(reason === undefined ? {} : { reason }) });
    for (const modifier of state.modifiers.values()) {
      if (modifier.holder === id) removeModifier(state, modifier.id, 'holderDied', publish);
    }
    for (const child of state.entities.values()) {
      if (child.definition.summoner === id && child.hp > 0) {
        changeHp(state, child.definition.id, -child.hp, child.definition.id, publish, 'summonerDied');
      }
    }
  }
  return hp - entity.hp;
}

function departEntity(state: State, id: string, reason: string, publish: Publish): void {
  const entity = entityAt(state, id);
  if (entity.departed) return;
  putEntity(state, { ...entity, hp: 0, departed: true });
  publish({ kind: 'entityDeparted', target: id, reason });
  for (const modifier of state.modifiers.values()) {
    if (modifier.holder === id) removeModifier(state, modifier.id, 'holderDeparted', publish);
  }
  for (const child of state.entities.values()) {
    if (child.definition.summoner === id && !child.departed) departEntity(state, child.definition.id, 'summonerDeparted', publish);
  }
}

function validateEnemyCapacity({ enemyCapacity, entities }: State): void {
  if (enemyCapacity === undefined) return;
  const occupied = countEnemyOccupants(entities.values());
  if (occupied > enemyCapacity) throw new Error(`Enemy formation capacity exceeded: ${occupied} / ${enemyCapacity}`);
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
      entities: new Map(), modifiers: new Map(), retired: new Set(), requests: [], id: 0,
      timeline: new Timeline(), timelineSeeds: new Map(), cycle: 0, points: definition.points, pointLimit: definition.pointLimit,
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
    return {
      ...(state.enemyCapacity === undefined ? {} : { enemyCapacity: state.enemyCapacity }),
      revision: this.version, av: state.timeline.av, cycle: state.cycle, points: state.points, pointLimit: state.pointLimit,
      ...(state.active === undefined ? {} : { active: state.active }),
      entities: [...state.entities.values()], modifiers: [...state.modifiers.values()],
      requests: state.requests.filter(activeRequest)
        .map(({ id, kind, actor, label, cause, sequence, stage, phase, priority, context }) =>
          ({ id, kind, actor, label, cause, sequence, stage, phase, priority, ...(context ? { context } : {}) })),
      stat: (entity, stat, view = 'effective') => frame.read({ entity, stat, view }),
      explain: (ref) => frame.explain(ref),
    };
  }

  commit(cause: string, operation: (draft: State, publish: Publish) => void, context: Fact['context'] = {}): readonly Fact[] {
    const draft: State = {
      ...this.state,
      entities: new Map(this.state.entities), modifiers: new Map(this.state.modifiers),
      retired: new Set(this.state.retired), requests: [...this.state.requests], timeline: this.state.timeline.clone(),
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
        if (hp !== entity.hp) publish({ kind: 'hpChanged', target: id, amount: hp - entity.hp, reason: 'maxHpChanged' });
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
    for (const [id, entity] of state.entities) {
      if (!alive(state, id) || entity.definition.natural === false) continue;
      const speed = frame.read({ entity: id, stat: 'spd', view: 'effective' });
      if (!Number.isFinite(speed) || speed <= 0) throw new Error(`Invalid speed for ${id}`);
      speeds.set(id, speed);
      const ratio = state.timelineSeeds.get(id);
      if (ratio !== undefined) state.timeline.add(id, ratio, speed);
    }
    state.timelineSeeds.clear();
    state.timeline.reconcile(speeds);
    for (const [id, entity] of state.entities) {
      const ag = state.timeline.gauge(id);
      if (ag !== undefined && ag !== entity.ag) putEntity(state, { ...entity, ag });
    }
  }

  effects(cause: string, effects: readonly Effect[], context?: Fact['context']): readonly Fact[] {
    return this.commit(cause, (draft, publish) => {
      for (const effect of effects) applyEffect(draft, effect, cause, publish, context);
    }, context);
  }
}

export function applyEffect(state: State, effect: Effect, cause: string, publish: Publish, context?: Fact['context']): void {
  switch (effect.kind) {
    case 'unsupported':
      throw new Error(effect.reason);
    case 'points': {
      if (!Number.isSafeInteger(effect.amount)) throw new Error('Skill points require integer changes');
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
    case 'energy': {
      const entity = entityAt(state, effect.entity);
      if (entity.hp <= 0) return;
      const energy = bounded(entity.energy + effect.amount, 0, entity.definition.energyMax ?? 0);
      putEntity(state, { ...entity, energy });
      if (energy !== entity.energy) publish({
        kind: 'energyChanged', target: effect.entity, amount: energy - entity.energy,
        ...(effect.source === undefined ? {} : { actor: effect.source }),
      });
      return;
    }
    case 'counter': {
      const entity = entityAt(state, effect.entity);
      const start = effect.set ? 0 : entity.counters[effect.key] ?? 0;
      const next = bounded(start + effect.amount, effect.min ?? 0, effect.max ?? Infinity);
      putEntity(state, { ...entity, counters: { ...entity.counters, [effect.key]: next } });
      return;
    }
    case 'heal': {
      if (!Number.isFinite(effect.amount) || effect.amount < 0) throw new Error('Invalid healing');
      if (!alive(state, effect.target)) return;
      const amount = changeHp(state, effect.target, effect.amount, effect.source, publish);
      publish({ kind: 'healed', actor: effect.source, target: effect.target, amount, nominalAmount: effect.amount });
      return;
    }
    case 'loseHp': {
      if (!Number.isFinite(effect.amount) || effect.amount < 0) throw new Error('Invalid HP loss');
      const hp = entityAt(state, effect.target).hp;
      const loss = Math.min(effect.amount, Math.max(0, hp - (effect.floor ?? 0)));
      changeHp(state, effect.target, -loss, effect.source, publish);
      return;
    }
    case 'modifier': {
      const modifier = effect.modifier;
      if (!alive(state, modifier.holder)) throw new Error(`Inactive modifier holder ${modifier.holder}`);
      if (modifier.values?.debuff === 1 && entityAt(state, modifier.holder).definition.immuneToDebuffs) return;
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
          ...lifetime, firstTurn: lifetime.firstTurn ?? previous?.lifetime?.firstTurn ?? entity.turns + 1,
        } };
      }
      state.modifiers.set(modifier.id, record);
      publish({ kind: previous ? 'modifierChanged' : 'modifierAdded', actor: modifier.source, target: modifier.holder, modifier: record });
      return;
    }
    case 'removeModifier':
      removeModifier(state, effect.id, effect.reason, publish);
      return;
    case 'advanceBatch':
    case 'breakDelay':
    case 'thawAdvance': {
      const batch = `advanceBatch:${++state.id}`;
      for (const { entity } of effect.targets) {
        entityAt(state, entity);
        const ratio = state.timelineSeeds.get(entity);
        if (ratio !== undefined && alive(state, entity)) {
          state.timeline.add(entity, ratio, panel(state).read({ entity, stat: 'spd', view: 'effective' }));
          state.timelineSeeds.delete(entity);
        }
      }
      const applied = state.timeline.adjust(effect, (id) => alive(state, id));
      for (const { entity, action, amount } of applied) {
        publish({ kind: 'timelineAdjusted', target: entity, action, amount, batch, reason: effect.kind === 'breakDelay' ? effect.reason : effect.kind });
        if (amount !== 0) publish({ kind: 'agChanged', target: entity, action, amount, batch });
      }
      return;
    }
    case 'depart':
      departEntity(state, effect.entity, effect.reason, publish);
      return;
    case 'lockToughness': {
      const entity = entityAt(state, effect.entity);
      if (entity.hp > 0) putEntity(state, { ...entity, toughnessLocked: effect.locked });
      return;
    }
    case 'spawn':
      createEntity(state, effect.entity, effect.ratio ?? effect.entity.initialAgRatio ?? 1);
      publish({ kind: 'entitySpawned', target: effect.entity.id });
      return;
    case 'enqueue': {
      const { request } = effect;
      entityAt(state, request.actor);
      const sequence = ++state.id;
      state.requests.push({
        id: `request:${sequence}`, sequence, kind: request.kind, actor: request.actor, label: request.label, cause, request, ...(context ? { context } : {}),
        stage: 'queued', phase: request.phase ?? 'open', priority: request.priority ?? (request.kind === 'followUp' ? 'reaction' : 'standard'),
      });
      publish({ kind: 'requestEnqueued', actor: request.actor, request: `request:${sequence}` });
      return;
    }
    case 'cancelRequest': {
      const current = state.requests.find(({ id }) => id === effect.id);
      if (!current || !activeRequest(current) || current.stage === 'executing') return;
      updateRequest(state, current.id, 'cancelled');
      publish({ kind: 'requestCancelled', actor: current.actor, request: current.id, reason: effect.reason });
      for (const cleanup of current.request.onCancel ?? []) applyEffect(state, cleanup, current.id, publish, context);
      return;
    }
  }
}
