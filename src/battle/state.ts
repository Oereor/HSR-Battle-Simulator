import { evaluateStats } from '../stat/evaluate.js';
import type { StatFrame } from '../stat/types.js';
import type {
  BattleDefinition, BattleView, Effect, EntityDefinition, EntityState, Fact, Modifier, PendingRequest, Request,
} from './types.js';

export const fullAG = 10_000;

interface QueuedRequest extends PendingRequest {
  readonly request: Request;
}

export interface State {
  readonly entities: Map<string, EntityState>;
  readonly modifiers: Map<string, Modifier>;
  readonly retired: Set<string>;
  readonly requests: QueuedRequest[];
  points: number;
  pointLimit: number;
  id: number;
  av: number;
  cycle: number;
  active?: string;
}

export type FactInput = Omit<Fact, 'id' | 'revision' | 'cause'>;
export type Publish = (fact: FactInput) => void;

export function entityAt(state: State, id: string): EntityState {
  const entity = state.entities.get(id);
  if (!entity) throw new Error(`Unknown entity ${id}`);
  return entity;
}

export function alive(state: State, id: string): boolean {
  return (state.entities.get(id)?.hp ?? 0) > 0;
}

export function bounded(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || min > max) throw new Error('Invalid finite resource value or bounds');
  return Math.max(min, Math.min(max, value));
}

export function putEntity(state: State, entity: EntityState): void {
  state.entities.set(entity.definition.id, entity);
}

function createEntity(state: State, input: EntityDefinition, ratio: number): void {
  const definition = structuredClone(input);
  if (state.entities.has(definition.id)) throw new Error(`Duplicate entity ${definition.id}`);
  if (definition.summoner && !alive(state, definition.summoner)) throw new Error(`Inactive summoner ${definition.summoner}`);
  const hp = evaluateStats([{ entity: definition.id, stats: definition.stats }])
    .read({ entity: definition.id, stat: 'hp', view: 'effective' });
  if (hp <= 0 || !Number.isFinite(ratio) || ratio < 0) throw new Error(`Invalid entity seed ${definition.id}`);
  if (!Number.isFinite(definition.toughness ?? 0) || (definition.toughness ?? 0) < 0) {
    throw new Error(`Invalid toughness for ${definition.id}`);
  }
  putEntity(state, {
    definition, hp, maxHp: hp,
    toughness: definition.toughness ?? 0,
    energy: bounded(definition.initialEnergy ?? 0, 0, definition.energyMax ?? 0),
    ag: ratio * fullAG, turns: 0, counters: {},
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

export class BattleState {
  private state: State;
  private frame: StatFrame;
  private version = 0;
  private factId = 0;

  constructor(definition: BattleDefinition) {
    if (!Number.isSafeInteger(definition.pointLimit) || !Number.isSafeInteger(definition.points) ||
      definition.points < 0 || definition.points > definition.pointLimit) throw new Error('Invalid initial skill points');
    this.state = {
      entities: new Map(), modifiers: new Map(), retired: new Set(), requests: [], id: 0,
      av: 0, cycle: 0, points: definition.points, pointLimit: definition.pointLimit,
    };
    for (const entity of definition.entities) createEntity(this.state, entity, entity.initialAgRatio ?? 1);
    this.frame = panel(this.state);
  }

  current(): State {
    return this.state;
  }

  view(): BattleView {
    const state = this.state;
    const frame = this.frame;
    return {
      revision: this.version, av: state.av, cycle: state.cycle, points: state.points, pointLimit: state.pointLimit,
      ...(state.active === undefined ? {} : { active: state.active }),
      entities: [...state.entities.values()], modifiers: [...state.modifiers.values()],
      requests: state.requests.map(({ id, kind, actor, label, cause }) => ({ id, kind, actor, label, cause })),
      stat: (entity, stat, view = 'effective') => frame.read({ entity, stat, view }),
      explain: (ref) => frame.explain(ref),
    };
  }

  commit(cause: string, operation: (draft: State, publish: Publish) => void): readonly Fact[] {
    const draft: State = {
      ...this.state,
      entities: new Map(this.state.entities), modifiers: new Map(this.state.modifiers),
      retired: new Set(this.state.retired), requests: [...this.state.requests],
    };
    const facts: FactInput[] = [];
    const publish: Publish = (fact) => facts.push(fact);
    operation(draft, publish);
    const frame = panel(draft);
    for (const [id, entity] of draft.entities) {
      const maxHp = frame.read({ entity: id, stat: 'hp', view: 'effective' });
      if (maxHp <= 0) throw new Error(`Invalid max HP for ${id}`);
      if (maxHp !== entity.maxHp) {
        const hp = (entity.hp / entity.maxHp) * maxHp;
        putEntity(draft, { ...entity, hp, maxHp });
        if (hp !== entity.hp) publish({ kind: 'hpChanged', target: id, amount: hp - entity.hp, reason: 'maxHpChanged' });
      }
      if (entity.hp > 0 && entity.definition.natural !== false &&
        frame.read({ entity: id, stat: 'spd', view: 'effective' }) <= 0) throw new Error(`Invalid speed for ${id}`);
    }
    this.state = draft;
    this.frame = frame;
    const revision = ++this.version;
    return facts.map((fact) => ({ ...fact, cause, revision, id: `event:${++this.factId}` }));
  }

  effects(cause: string, effects: readonly Effect[]): readonly Fact[] {
    return this.commit(cause, (draft, publish) => {
      for (const effect of effects) applyEffect(draft, effect, cause, publish);
    });
  }
}

function applyEffect(state: State, effect: Effect, cause: string, publish: Publish): void {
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
      if (energy !== entity.energy) publish({ kind: 'energyChanged', target: effect.entity, amount: energy - entity.energy });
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
    case 'advance': {
      const entity = entityAt(state, effect.entity);
      if (!Number.isFinite(effect.ratio)) throw new Error('Invalid action advance');
      putEntity(state, { ...entity, ag: Math.max(0, entity.ag - effect.ratio * fullAG) });
      return;
    }
    case 'spawn':
      createEntity(state, effect.entity, effect.ratio ?? effect.entity.initialAgRatio ?? 1);
      publish({ kind: 'entitySpawned', target: effect.entity.id });
      return;
    case 'enqueue':
      if (!state.entities.has(effect.request.actor) || !effect.request.triggered && !alive(state, effect.request.actor)) return;
      state.requests.push({
        id: `request:${++state.id}`, kind: effect.request.kind, actor: effect.request.actor,
        label: effect.request.label, cause, request: effect.request,
      });
      return;
  }
}
