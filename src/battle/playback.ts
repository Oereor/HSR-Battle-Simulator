import { actionDamageEntry, projectActionHistory } from './presentation.js';
import type { BattleRuntime } from './runtime.js';
import type { BattleCheckpointSummary } from './inspection.js';
import type { ActionHistoryRow, AttackPresentation, BattleDamageTrace, BattleSnapshot, Element, Fact, TraceEntry } from './types.js';
import { SkillObservations, type SkillObservation } from './skill-observation.js';

export interface PlaybackDamage {
  readonly sequence: number;
  readonly id: string;
  readonly actor?: string | undefined;
  readonly target: string;
  readonly side: 'ally' | 'enemy' | 'unknown';
  readonly amount: number;
  readonly theoreticalDamage?: number | undefined;
  readonly creditedDamage: number;
  readonly hpLoss?: number | undefined;
  readonly element?: Element | undefined;
  readonly kind: string;
  readonly trueDamage: boolean;
  readonly attack?: string | undefined;
  readonly presentation?: AttackPresentation | undefined;
}

export interface PlaybackNode {
  readonly session: number;
  readonly checkpoint: BattleCheckpointSummary;
  readonly fromTrace: number;
  readonly label: string;
  readonly skill?: SkillObservation;
  readonly actions: readonly ActionHistoryRow[];
  readonly damage: readonly PlaybackDamage[];
  readonly totals: Readonly<Record<'ally' | 'enemy' | 'unknown', number>>;
}

export function projectPlaybackDamage(entries: readonly TraceEntry[], snapshot: BattleSnapshot): readonly PlaybackDamage[] {
  const teams = new Map(snapshot.entities.map(entity => [entity.definition.id, entity.definition.team]));
  return entries.flatMap(entry => {
    const credited = actionDamageEntry(entry);
    if (!credited) return [];
    const damage = entry.kind === 'damage' ? entry.detail as BattleDamageTrace : undefined;
    const fact = entry.kind === 'event' ? entry.detail as Fact : undefined;
    const actor = damage?.actor ?? fact?.actor ?? entry.context.actor;
    const team = damage?.sourceTeam ?? fact?.sourceTeam ?? (actor && teams.get(actor));
    return [{ sequence: entry.sequence, id: damage?.id ?? fact?.id ?? String(entry.sequence),
      actor, target: credited.target, side: team === 'ally' || team === 'enemy' ? team : 'unknown',
      amount: credited.amount, theoreticalDamage: credited.theoreticalDamage, creditedDamage: credited.creditedDamage, hpLoss: credited.hpLoss, element: damage?.element, kind: damage?.kind === 'regular' ? damage.damageKind ?? 'skill' : damage?.kind ?? 'unknown',
      trueDamage: !!(damage && 'trueDamage' in damage && damage.trueDamage),
      attack: damage && 'attack' in damage ? damage.attack : entry.context.attack,
      presentation: damage?.attackPresentation } satisfies PlaybackDamage];
  });
}

/** Disjoint trace intervals preserve completion order, including suspended parents. */
export class PlaybackProjection {
  private collectedTrace = 0;
  private boundaryTrace = 0;
  private checkpointCount = 0;
  private entries: TraceEntry[] = [];
  private readonly rows: PlaybackNode[] = [];
  private readonly skills = new SkillObservations();

  constructor(readonly session: number) {}

  collect(runtime: BattleRuntime): readonly PlaybackNode[] {
    const incoming = runtime.history(this.collectedTrace);
    this.entries.push(...incoming);
    this.collectedTrace += incoming.length;
    let position = 0;
    let segment: TraceEntry[] = [];
    const added: PlaybackNode[] = [];
    const checkpoints = runtime.inspectionCheckpointsSince
      ? runtime.inspectionCheckpointsSince(this.checkpointCount) : runtime.inspectionCheckpoints(this.boundaryTrace);
    this.checkpointCount += checkpoints.length;
    if (!checkpoints.length) return [];
    const snapshot = runtime.snapshot();
    const entities = new Map(snapshot.entities.map(({ definition }) => [definition.id, definition]));
    for (const checkpoint of checkpoints) {
      while (position < this.entries.length && this.entries[position]!.sequence <= checkpoint.trace) segment.push(this.entries[position++]!);
      const entries = segment;
      const major = ['opening', 'action', 'phase', 'wave', 'terminal'].includes(checkpoint.boundary);
      const observable = entries.some(entry => actionDamageEntry(entry) || entry.kind === 'event' &&
        ['healed', 'hpChanged', 'resourceChanged', 'modifierAdded', 'modifierRemoved'].includes(entry.label));
      if (!major && !observable) continue;
      const damage = projectPlaybackDamage(entries, snapshot);
      const actions = projectActionHistory(entries, new Map());
      const skill = this.skills.collect(entries, checkpoint.action, entities);
      const totals = { ally: 0, enemy: 0, unknown: 0 };
      for (const hit of damage) totals[hit.side] += hit.amount;
      const row = { session: this.session, checkpoint, fromTrace: this.boundaryTrace,
        label: actions.find(action => action.id === checkpoint.action)?.label ?? entries.at(-2)?.label ?? checkpoint.boundary,
        ...(skill ? { skill } : {}), actions, damage, totals };
      this.rows.push(row);
      added.push(row);
      this.boundaryTrace = checkpoint.trace;
      segment = [];
    }
    this.entries = this.entries.filter(entry => entry.sequence > this.boundaryTrace);
    return added;
  }

  nodes(): readonly PlaybackNode[] { return this.rows; }
}

export function aggregatePlaybackDamage(damage: readonly PlaybackDamage[]) {
  const groups = new Map<string, PlaybackDamage>();
  for (const hit of damage) {
    const key = JSON.stringify([hit.target, hit.side, hit.element, hit.kind, hit.trueDamage]);
    const previous = groups.get(key);
    groups.set(key, previous ? { ...previous, amount: previous.amount + hit.amount,
      creditedDamage: previous.creditedDamage + hit.creditedDamage,
      theoreticalDamage: previous.theoreticalDamage === undefined || hit.theoreticalDamage === undefined ? undefined : previous.theoreticalDamage + hit.theoreticalDamage,
      hpLoss: previous.hpLoss === undefined || hit.hpLoss === undefined ? undefined : previous.hpLoss + hit.hpLoss } : hit);
  }
  return [...groups.values()];
}

/** Actual attack recipients, excluding damage triggered without an attack hit. */
export function actualAttackTargets(damage: readonly PlaybackDamage[]): readonly PlaybackDamage[] {
  return damage.filter(hit => !!hit.attack && ['skill', 'additional', 'elation'].includes(hit.kind));
}
