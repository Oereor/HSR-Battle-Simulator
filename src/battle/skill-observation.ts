import { windowControl } from './input-control.js';
import type { BattleDamageTrace, EntityDefinition, Fact, InputWindow, TraceEntry } from './types.js';

export interface SkillObservation {
  readonly actor: string;
  readonly name: string;
  readonly target?: string;
  readonly chosen: boolean;
  readonly automatic: readonly string[];
  readonly recipients: readonly string[];
}

interface Cast {
  readonly actor: string;
  readonly name: string;
  readonly target?: string;
  readonly chosen: boolean;
  readonly automatic: Set<string>;
  readonly recipients: Set<string>;
  declaredTargets?: true;
}

const recipientKinds = new Set<Fact['kind']>(['healed', 'energyChanged', 'resourceChanged',
  'modifierAdded', 'modifierChanged', 'timelineAdjusted', 'agChanged']);

/** Skill facts can straddle observation windows or be suspended by another action. */
export class SkillObservations {
  private readonly actors = new Map<string, Cast>();
  private readonly windows = new Map<string, InputWindow>();
  private readonly choices = new Map<string, string>();

  collect(entries: readonly TraceEntry[], checkpointAction: string,
    entities: ReadonlyMap<string, EntityDefinition>): SkillObservation | undefined {
    let recent: Cast | undefined;
    let current: Cast | undefined;
    for (const entry of entries) {
      const action = entry.context.action;
      if (entry.kind === 'window') {
        const window = entry.detail as InputWindow;
        if (window.kind === 'target') this.windows.set(window.id, window);
      }
      if (entry.kind === 'choice' || entry.kind === 'windowSuspended') {
        const window = this.windows.get(entry.cause);
        if (entry.kind === 'choice' && action && window?.actor && window.origin !== 'chainTarget' &&
            windowControl(window, entities.get(window.actor)) === 'player') {
          this.choices.set(action, (entry.detail as { selected: string }).selected);
        }
        this.windows.delete(entry.cause);
      }
      if (!action) continue;
      const fact = entry.kind === 'event' ? entry.detail as Fact : undefined;
      if (fact?.kind === 'skillStarted' && fact.actor && fact.skill) {
        const selected = this.choices.get(action);
        this.choices.delete(action);
        const cast = { actor: fact.actor, name: fact.skillName ?? fact.skill,
          ...(fact.target === undefined ? {} : { target: fact.target }),
          chosen: selected !== undefined && selected === fact.target, automatic: new Set<string>(), recipients: new Set<string>() };
        this.actors.set(action, cast);
        recent = cast;
      }
      const cast = this.actors.get(action);
      if (!cast) continue;
      if (action === checkpointAction) current = cast;
      if (fact?.target && recipientKinds.has(fact.kind)) {
        if (fact.kind !== 'energyChanged' || (fact.amount ?? 0) > 0) cast.recipients.add(fact.target);
      }
      if (fact?.kind === 'skillTargetsResolved' && fact.actor === cast.actor && fact.skillTargeting) {
        if (!cast.declaredTargets) cast.automatic.clear();
        cast.declaredTargets = true;
        for (const id of [...fact.skillTargeting.primary, ...fact.skillTargeting.secondary ?? []]) {
          if (id !== cast.target) cast.automatic.add(id);
        }
      }
      if (entry.kind === 'damage') {
        const damage = entry.detail as BattleDamageTrace;
        if (damage.actor === cast.actor && !cast.target && !cast.declaredTargets && damage.attackPresentation?.primary) {
          cast.automatic.add(damage.attackPresentation.primary);
        }
      }
      if (fact?.kind === 'actionCompleted' || fact?.kind === 'actionSkipped') {
        this.actors.delete(action);
        this.choices.delete(action);
      }
    }
    const cast = current ?? this.actors.get(checkpointAction) ?? recent;
    if (!cast) return undefined;
    const { actor, name, target, chosen } = cast;
    return { actor, name, ...(target === undefined ? {} : { target }), chosen, automatic: [...cast.automatic],
      recipients: [...cast.recipients].filter(id => id !== cast.target && !cast.automatic.has(id)) };
  }
}
