import type { RequestKind, SettlementWindow } from './scheduler.js';

export type EntityId = string;
export type Team = 'allies' | 'enemies';
export type EntityKind = 'avatar' | 'monster' | 'battleEvent' | 'servant';
export type Scalar = number | boolean | string;
export type Stat = 'attack' | 'defense' | 'speed';
export type Scope = 'execution' | 'template' | 'modifier';
export type Flag = 'noAction' | 'noSkill' | 'noUltimate';
export type SkillKind = 'basic' | 'skill' | 'ultimate';

export type Target =
  | { readonly kind: 'self' | 'selected' | 'modifierOwner' | 'modifierSource' | 'eventActor' | 'eventTarget' | 'hitTarget' }
  | { readonly kind: 'entity'; readonly id: EntityId }
  | { readonly kind: 'allies' | 'enemies'; readonly includeSelf?: boolean }
  | { readonly kind: 'random'; readonly from: Target };

export type Resource =
  | { readonly kind: 'energy' | 'entityBP' | 'teamBP' }
  | { readonly kind: 'special'; readonly key: string };

export type Expression =
  | { readonly kind: 'literal'; readonly value: Scalar }
  | { readonly kind: 'var'; readonly scope: Scope; readonly name: string }
  | { readonly kind: 'stat'; readonly target: Target; readonly stat: Stat }
  | { readonly kind: 'resource'; readonly target: Target; readonly resource: Resource }
  | { readonly kind: 'count'; readonly target: Target }
  | { readonly kind: 'random' }
  | { readonly kind: 'binary'; readonly op: '+' | '-' | '*' | '/' | 'min' | 'max'; readonly left: Expression; readonly right: Expression };

export type Predicate =
  | { readonly kind: 'compare'; readonly op: 'eq' | 'lt' | 'lte' | 'gt' | 'gte'; readonly left: Expression; readonly right: Expression }
  | { readonly kind: 'hasTarget'; readonly target: Target }
  | { readonly kind: 'hasModifier'; readonly target: Target; readonly modifier: string }
  | { readonly kind: 'phase'; readonly phase: string }
  | { readonly kind: 'event'; readonly ids: Readonly<Partial<Pick<BattleEvent, 'actor' | 'target' | 'skillId' | 'abilityId' | 'modifierId'>>> }
  | { readonly kind: 'isEventTarget' | 'isEventActor'; readonly target: Target }
  | { readonly kind: 'all' | 'any'; readonly predicates: readonly Predicate[] }
  | { readonly kind: 'not'; readonly predicate: Predicate };

export interface Call {
  readonly actor?: Target;
  readonly targets?: Target;
  readonly ability?: string;
  readonly skill?: string;
}

export interface InsertOptions {
  readonly precheck?: Predicate;
  readonly activate?: Predicate;
  readonly onCancel?: readonly Task[];
}

export type Task =
  | { readonly type: 'attack'; readonly target: Target; readonly hits: readonly HitDefinition[] }
  | { readonly type: 'damage' | 'heal' | 'shield'; readonly target: Target; readonly amount: Expression }
  | { readonly type: 'toughness'; readonly target: Target; readonly amount: Expression }
  | { readonly type: 'resource'; readonly target: Target; readonly resource: Resource; readonly delta: Expression }
  | { readonly type: 'advance'; readonly target: Target; readonly fraction: Expression }
  | { readonly type: 'addModifier'; readonly target: Target; readonly modifier: string }
  | { readonly type: 'removeModifier'; readonly target: Target; readonly modifier: string; readonly onlyFromActor?: boolean }
  | { readonly type: 'removeSelfModifier' }
  | { readonly type: 'declare' | 'set'; readonly scope: Scope; readonly name: string; readonly value: Expression }
  | { readonly type: 'if'; readonly predicate: Predicate; readonly then: readonly Task[]; readonly else?: readonly Task[] }
  | { readonly type: 'template'; readonly template: string; readonly args: Readonly<Record<string, Expression>> }
  | ({ readonly type: 'triggerAbility' } & Call)
  | ({ readonly type: 'insertAction' | 'insertAbility'; readonly saveAs?: string } & Call & InsertOptions)
  | { readonly type: 'cancelRequest'; readonly request: Expression }
  | { readonly type: 'spawn'; readonly definition: string; readonly team?: Team; readonly saveAs?: string }
  | { readonly type: 'removeEntity'; readonly target: Target }
  | { readonly type: 'setPhase'; readonly phase: string };

export interface HitDefinition {
  readonly power: Expression;
  readonly toughness?: Expression;
}

export interface AbilityDefinition {
  readonly id: string;
  readonly tasks: readonly Task[];
  readonly variables?: Readonly<Record<string, Scalar>>;
}

export interface TaskListTemplate {
  readonly id: string;
  readonly parameters: readonly string[];
  readonly tasks: readonly Task[];
}

export interface ResourceAmount { readonly resource: Resource; readonly amount: number }
export interface SkillDefinition {
  readonly id: string;
  readonly ability: string;
  readonly kind: SkillKind;
  readonly target?: 'none' | 'ally' | 'enemy' | 'any';
  readonly costs?: readonly (readonly ResourceAmount[])[];
}

export interface ModifierDefinition {
  readonly id: string;
  readonly stacking?: 'independent' | 'refresh' | 'stack';
  readonly maxStacks?: number;
  readonly duration?: number;
  readonly stats?: Readonly<Partial<Record<Stat, number>>>;
  readonly flags?: readonly Flag[];
  readonly variables?: Readonly<Record<string, Scalar>>;
  readonly callbacks?: readonly Callback[];
}

export interface Callback {
  readonly event: Exclude<EventType, 'battleEnded'>;
  readonly priority?: number;
  readonly when?: Predicate;
  readonly tasks: readonly Task[];
}

export interface ResourcePool { value: number; readonly max: number }
export interface EntityDefinition {
  readonly id: string;
  readonly kind: EntityKind;
  readonly team: Team;
  readonly hp?: number;
  readonly toughness?: number;
  readonly stats?: Readonly<Partial<Record<Stat, number>>>;
  readonly energy?: Readonly<ResourcePool>;
  readonly entityBP?: Readonly<ResourcePool>;
  readonly special?: Readonly<Record<string, Readonly<ResourcePool>>>;
  readonly skills?: readonly string[];
  readonly modifiers?: readonly string[];
  readonly action?: { readonly gauge: number; readonly initial?: number };
}

export interface EntityInstance {
  readonly id: EntityId;
  readonly definitionId: string;
  readonly kind: EntityKind;
  readonly team: Team;
  readonly summoner?: EntityId;
  alive: boolean;
  removed: boolean;
  readonly health?: { hp: number; readonly max: number; shield: number };
  readonly toughness?: ResourcePool;
  readonly baseStats: Readonly<Record<Stat, number>>;
  readonly energy?: ResourcePool;
  readonly entityBP?: ResourcePool;
  readonly special: Record<string, ResourcePool>;
  readonly skills: readonly string[];
  readonly action?: { readonly gauge: number; remaining: number };
}

export interface ModifierInstance {
  readonly id: string;
  readonly definitionId: string;
  readonly owner: EntityId;
  readonly source: EntityId;
  readonly sourceExecutionId?: string;
  stacks: number;
  remaining?: number;
  readonly flags: readonly Flag[];
  readonly variables: Map<string, Scalar>;
  readonly callbacks: readonly Callback[];
}

export interface ActionInput {
  readonly skill: string;
  readonly targets?: readonly EntityId[];
}

export interface ActionRequest extends InsertOptions {
  readonly kind: Exclude<RequestKind, 'natural'>;
  readonly actor: EntityId;
  readonly ability?: string;
  readonly skill?: string;
  readonly targets?: readonly EntityId[];
}

export interface ExecutionContext {
  readonly actor: EntityId;
  readonly targets: readonly EntityId[];
  readonly actionId?: string;
  readonly executionId?: string;
  readonly skillId?: string;
  readonly abilityId?: string;
  readonly modifierId?: string;
  readonly event?: BattleEvent;
  readonly hitTarget?: EntityId;
  readonly causeId?: string;
}

export interface AbilityExecution extends ExecutionContext {
  readonly executionId: string;
  readonly abilityId: string;
}

export interface BattleConfig {
  readonly entities: readonly EntityDefinition[];
  readonly abilities: readonly AbilityDefinition[];
  readonly skills?: readonly SkillDefinition[];
  readonly modifiers?: readonly ModifierDefinition[];
  readonly templates?: readonly TaskListTemplate[];
  readonly initial: readonly string[];
  readonly phase?: string;
  readonly teamBP?: Readonly<Partial<Record<Team, Readonly<ResourcePool>>>>;
}

export type Outcome = Team | 'draw';
export interface BattleState {
  readonly clock: number;
  readonly phase: string;
  readonly outcome?: Outcome;
  readonly window: SettlementWindow;
  readonly entities: readonly EntityInstance[];
  readonly modifiers: readonly (Omit<ModifierInstance, 'variables'> & { readonly variables: Readonly<Record<string, Scalar>> })[];
  readonly teamBP: Readonly<Record<Team, Readonly<ResourcePool>>>;
  readonly pendingRequests: readonly string[];
}

export interface EventPayloads {
  battleEnded: { outcome: Outcome };
  clockAdvanced: { elapsed: number };
  turnStarted: { kind: 'natural' | 'insertAction' };
  turnEnded: { kind: 'natural' | 'insertAction' };
  actionStarted: { kind: RequestKind };
  actionEnded: { kind: RequestKind };
  skillStarted: object;
  skillEnded: object;
  abilityStarted: object;
  abilityEnded: object;
  attackStarted: { hits: number };
  attackEnded: { hits: number };
  hitStarted: { index: number };
  hitEnded: { index: number };
  damage: { amount: number; absorbed: number };
  healed: { amount: number };
  shieldChanged: { value: number; delta: number };
  toughnessChanged: { value: number; delta: number };
  broken: object;
  resourceChanged: { resource: Resource; team?: Team; value: number; delta: number; reason: 'payment' | 'task' };
  actionAdvanced: { remaining: number; delta: number };
  modifierAdded: { definitionId: string; stacks: number };
  modifierRefreshed: { definitionId: string; stacks: number };
  modifierRemoved: { definitionId: string; reason: 'task' | 'expired' | 'removed' | 'death' };
  entitySpawned: { definitionId: string };
  entityDied: object;
  entityRemoved: object;
  phaseChanged: { from: string; to: string };
  requestQueued: { kind: ActionRequest['kind'] };
  requestStarted: { kind: ActionRequest['kind'] };
  requestCompleted: { kind: ActionRequest['kind'] };
  requestCancelled: { kind: ActionRequest['kind']; reason: string };
}

export type EventType = keyof EventPayloads;
export interface EventIdentity {
  readonly id: string;
  readonly time: number;
  readonly actor?: EntityId;
  readonly target?: EntityId;
  readonly targets?: readonly EntityId[];
  readonly causeId?: string;
  readonly actionId?: string;
  readonly executionId?: string;
  readonly skillId?: string;
  readonly abilityId?: string;
  readonly modifierId?: string;
  readonly requestId?: string;
  readonly attackId?: string;
  readonly hitId?: string;
}
export type BattleEvent = {
  [K in EventType]: EventIdentity & { readonly type: K; readonly data: Readonly<EventPayloads[K]> }
}[EventType];

export type StepResult =
  | { readonly kind: 'progress' }
  | { readonly kind: 'input'; readonly actor: EntityId }
  | { readonly kind: 'finished'; readonly outcome: Outcome }
  | { readonly kind: 'stalled' };
