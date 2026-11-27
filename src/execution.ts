import type {
  ActionInput, ActionRequest, BattleEvent, EntityId, ExecutionContext, ExecutionStatus, HitDefinition, ModifierInstance, Scalar, Task,
} from './model.js';
import type { DamageContext, ValueChange } from './resolution.js';
import type { RuntimeContext } from './runtime.js';
import type { RequestKind, SettlementWindow } from './scheduler.js';

export interface Pending extends ActionRequest {
  readonly id: string;
  readonly source: ExecutionContext;
  context: RuntimeContext;
}

export interface ActionFrame {
  readonly kind: RequestKind;
  readonly request?: Pending;
  context: RuntimeContext;
  input?: ActionInput;
  gaugeReset?: true;
  status: ExecutionStatus;
}

export interface AbilityFrame {
  readonly id: string;
  readonly origin: RuntimeContext;
  readonly action?: ActionFrame;
  readonly preparation?: PreparationFrame;
  committed: boolean;
  cancelled: boolean;
}

export interface PreparationFrame {
  readonly action: ActionFrame;
  readonly skill: string;
  readonly ability: string;
  result?: { readonly eventId: string; readonly reason?: string };
}

export type TargetedTask = Exclude<Extract<Task, { readonly target: object }>,
  { readonly type: 'declareEntityVariable' | 'setEntityVariable' }>;
export type AttackTask = Extract<Task, { readonly type: 'attack' }>;
export interface AttackFrame {
  readonly task: AttackTask;
  readonly attacker: EntityId;
  readonly targets: readonly EntityId[];
  readonly contacted: Map<EntityId, number>;
}

export interface DetachedModifier {
  readonly instance: ModifierInstance;
  readonly changes: readonly (ValueChange & { readonly target: EntityId })[];
  readonly children: DetachedModifier[];
}

export type Instruction =
  | { readonly op: 'startPreparation' | 'finishPreparation'; readonly preparation: PreparationFrame }
  | { readonly op: 'rejectPreparation'; readonly action: ActionFrame; readonly reason: string }
  | { readonly op: 'commitAction'; readonly action: ActionFrame; readonly skill?: string; readonly ability?: string }
  | { readonly op: 'startActionEffects'; readonly action: ActionFrame; readonly skill?: string; readonly ability?: string }
  | { readonly op: 'beginSkill'; readonly action: ActionFrame; readonly skill: string }
  | { readonly op: 'finishSkill'; readonly action: ActionFrame }
  | { readonly op: 'finishAction'; readonly action: ActionFrame }
  | { readonly op: 'endTurn'; readonly action: ActionFrame }
  | { readonly op: 'tick'; readonly event: 'turnStarted' | 'turnEnded'; readonly action: ActionFrame }
  | { readonly op: 'finishRequest'; readonly action: ActionFrame }
  | { readonly op: 'beginAbility'; readonly ability: string; readonly actor: EntityId; readonly targets: readonly EntityId[];
      readonly args?: Readonly<Record<string, Scalar>>; readonly action?: ActionFrame; readonly preparation?: PreparationFrame }
  | { readonly op: 'abilityBody' | 'finishAbility'; readonly ability: AbilityFrame }
  | { readonly op: 'emitAbilityEnd'; readonly preparation?: PreparationFrame }
  | { readonly op: 'entityCleanup'; readonly entity: EntityId; readonly reason: 'death' | 'removed' }
  | { readonly op: 'attackNext'; readonly attack: AttackFrame; readonly index: number; readonly position: number }
  | { readonly op: 'attackEnd'; readonly attack: AttackFrame }
  | { readonly op: 'hitDamage' | 'hitToughness'; readonly target: EntityId; readonly hit: HitDefinition; readonly attack: AttackFrame }
  | { readonly op: 'commitDamage'; readonly damage: DamageContext; readonly proposed: number; readonly attack: AttackFrame }
  | { readonly op: 'hitEnd'; readonly target: EntityId; readonly index: number }
  | { readonly op: 'targetEffect'; readonly task: TargetedTask; readonly target: EntityId }
  | { readonly op: 'battleStart' }
  | { readonly op: 'addInitialModifier'; readonly modifier: string }
  | { readonly op: 'disposeModifier'; readonly detached: DetachedModifier };

export interface Listener {
  readonly modifierId: string;
  readonly index: number;
  readonly priority: number;
}

export type Frame =
  | { readonly kind: 'tasks'; readonly context: RuntimeContext; readonly tasks: readonly Task[];
      readonly cursor: number; readonly window: SettlementWindow; readonly ability?: AbilityFrame }
  | { readonly kind: 'event'; readonly context: RuntimeContext; readonly event: BattleEvent;
      readonly listeners: readonly Listener[]; readonly cursor: number }
  | { readonly kind: 'instruction'; readonly context: RuntimeContext; readonly instruction: Instruction };

export function frameWindow(frame: Frame): SettlementWindow {
  if (frame.kind === 'tasks') return frame.window;
  if (frame.kind === 'event') return 'callback';
  switch (frame.instruction.op) {
    case 'battleStart':
    case 'addInitialModifier': return 'battleStart';
    case 'startPreparation':
    case 'finishPreparation':
    case 'rejectPreparation':
    case 'commitAction': return 'prepareAction';
    case 'startActionEffects': return 'actionStarted';
    case 'finishSkill':
    case 'beginSkill': return 'skill';
    case 'beginAbility':
    case 'abilityBody':
    case 'finishAbility':
    case 'emitAbilityEnd': return 'ability';
    case 'attackNext':
    case 'attackEnd': return 'attack';
    case 'commitDamage':
    case 'hitDamage':
    case 'hitToughness':
    case 'hitEnd': return 'hit';
    case 'tick': return frame.instruction.event === 'turnStarted' ? 'turnStart' : 'cleanup';
    case 'endTurn':
    case 'finishAction':
    case 'finishRequest':
    case 'entityCleanup':
    case 'disposeModifier': return 'cleanup';
    case 'targetEffect': return frame.context.window ?? 'ability';
  }
}
