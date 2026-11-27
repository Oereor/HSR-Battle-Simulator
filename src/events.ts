import type { BattleEvent, EventIdentity, EventPayloads, EventType, EventValue, ModifierInstance } from './model.js';
import type { Listener } from './execution.js';
import type { RuntimeContext } from './runtime.js';

type EventField<K extends EventType> = Extract<EventValue, { event: K }>['field'];
type EventFields = { [K in EventType]: EventField<K> extends never ? Record<string, never> : Record<EventField<K>, true> };

const eventFields = {
  battleStarted: {}, battleEnded: { outcome: true }, clockAdvanced: { elapsed: true },
  turnStarted: { kind: true }, turnEnded: { kind: true },
  actionPreparing: { kind: true }, actionStarted: { kind: true }, actionInterrupted: { reason: true },
  actionEnded: { kind: true, status: true }, skillTargetsSelected: {}, skillPreparationStarted: { ability: true },
  skillPreparationEnded: { ability: true, status: true }, skillStarted: {}, skillEnded: { status: true },
  abilityStarted: {}, abilityEnded: {}, abilityCancelled: { reason: true },
  attackStarted: { hits: true }, attackEnded: { hits: true }, hitStarted: { index: true }, hitEnded: { index: true },
  damageProposed: { amount: true, power: true, critical: true, element: true },
  damage: { amount: true, absorbed: true, critical: true, element: true }, receivedAttack: { hits: true, element: true },
  statusAttempted: { definitionId: true, landed: true, probability: true }, healed: { amount: true },
  shieldChanged: { value: true, delta: true, ownerId: true }, toughnessChanged: { value: true, delta: true }, broken: {},
  resourceChanged: { 'resource.kind': true, team: true, value: true, delta: true, reason: true,
    poolKey: true, requested: true, before: true, previousMax: true, max: true },
  actionAdvanced: { remaining: true, delta: true }, modifierAdded: { definitionId: true, stacks: true },
  modifierRefreshed: { definitionId: true, stacks: true }, modifierStacked: { definitionId: true, stacks: true },
  modifierRemoved: { definitionId: true, reason: true }, entitySpawned: { definitionId: true }, entityDied: {}, entityRemoved: {},
  phaseChanged: { from: true, to: true }, waveChanged: { from: true, to: true },
  requestQueued: { kind: true }, requestStarted: { kind: true },
  requestCompleted: { kind: true, status: true }, requestCancelled: { kind: true, reason: true },
} satisfies EventFields;

function isEventType(value: unknown): value is EventType {
  return typeof value === 'string' && Object.hasOwn(eventFields, value);
}

export function isEventValueField(event: unknown, field: unknown): boolean {
  return isEventType(event) && typeof field === 'string' && Object.hasOwn(eventFields[event], field);
}

export function assertCallbackEvent(type: string): void {
  if (type === 'battleEnded' || !isEventType(type)) throw new Error('Unsupported callback event ' + type);
}

export class EventJournal {
  private readonly recorded: BattleEvent[] = [];

  constructor(private readonly record: boolean) {}

  trace(): readonly BattleEvent[] { return structuredClone(this.recorded); }

  publish<K extends EventType>(id: string, time: number, type: K, data: EventPayloads[K],
    ctx?: RuntimeContext, extra?: Partial<EventIdentity>): BattleEvent {
    const identity = ctx?.identity;
    const event = {
      id, type, time, data,
      ...(identity?.sourceRef === undefined ? {} : { sourceRef: identity.sourceRef }),
      ...(identity?.actor !== undefined ? { actor: identity.actor } : {}),
      ...(identity?.attacker !== undefined ? { attacker: identity.attacker } : {}),
      ...(identity?.targets.length ? { targets: identity.targets } : {}),
      ...(identity?.actionId !== undefined ? { actionId: identity.actionId } : {}),
      ...(identity?.executionId !== undefined ? { executionId: identity.executionId } : {}),
      ...(identity?.parentExecutionId !== undefined ? { parentExecutionId: identity.parentExecutionId } : {}),
      ...(identity?.callbackId !== undefined ? { callbackId: identity.callbackId } : {}),
      ...(identity?.skillId !== undefined ? { skillId: identity.skillId } : {}),
      ...(identity?.abilityId !== undefined ? { abilityId: identity.abilityId } : {}),
      ...(identity?.abilityStage !== undefined ? { abilityStage: identity.abilityStage } : {}),
      ...(identity?.template !== undefined ? { template: identity.template } : {}),
      ...(identity?.modifierId !== undefined ? { modifierId: identity.modifierId } : {}),
      ...(identity?.causeId !== undefined ? { causeId: identity.causeId } : {}),
      ...(ctx?.requestId !== undefined ? { requestId: ctx.requestId } : {}),
      ...(ctx?.attackId !== undefined ? { attackId: ctx.attackId } : {}),
      ...(ctx?.hitId !== undefined ? { hitId: ctx.hitId } : {}),
      ...extra,
    } as BattleEvent;
    if (this.record) this.recorded.push(event);
    return event;
  }
}

/** Listener membership and order are frozen at publication, with liveness checked when resumed. */
export function captureListeners(type: EventType, modifiers: Iterable<ModifierInstance>): Listener[] {
  if (type === 'battleEnded') return [];
  const listeners: Listener[] = [];
  for (const modifier of modifiers) {
    modifier.callbacks.forEach((callback, index) => {
      if (callback.event === type) listeners.push({ modifierId: modifier.id, index, priority: callback.priority ?? 0 });
    });
  }
  return listeners.sort((a, b) => b.priority - a.priority);
}
