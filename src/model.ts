import type { SourceRef } from './adapter.js';
import type { ExtensionCall } from './extensions.js';
import type { RequestKind, SettlementWindow } from './scheduler.js';

export type EntityId = string;
export type Team = 'allies' | 'enemies';
export type EntityKind = 'avatar' | 'monster' | 'battleEvent' | 'servant';
export type Scalar = number | boolean | string;
export const statNames = Object.freeze(['attack', 'defense', 'speed', 'critChance', 'critDamage', 'damageBoost', 'effectHit', 'effectResist'] as const);
export type Stat = typeof statNames[number];
export const entityValueFields = Object.freeze(['hp', 'maxHp', 'toughness', 'maxToughness', 'shield'] as const);
export type EntityValueField = typeof entityValueFields[number];
export const scopeNames = Object.freeze(['execution', 'template', 'modifier', 'callback', 'parameter'] as const);
export type Scope = typeof scopeNames[number];
export type Flag = 'noAction' | 'noSkill' | 'noUltimate';
export type SkillKind = 'basic' | 'skill' | 'ultimate';

export type Target =
  | { readonly kind: 'self' | 'selected' | 'modifierOwner' | 'modifierSource' | 'eventActor' | 'eventTarget' | 'eventTargets'
      | 'attacker' | 'eventAttacker' | 'hitTarget' | 'primary' }
  | { readonly kind: 'entity'; readonly id: EntityId }
  | { readonly kind: 'allies' | 'enemies'; readonly includeSelf?: boolean }
  | { readonly kind: 'random'; readonly from: Target }
  | { readonly kind: 'union'; readonly from: readonly Target[] }
  | { readonly kind: 'filter'; readonly from: Target; readonly entityKind?: EntityKind; readonly modifier?: string; readonly stat?: { readonly key: Stat; readonly minimum: number } }
  | { readonly kind: 'order'; readonly from: Target; readonly stat: Stat; readonly descending?: boolean }
  | { readonly kind: 'limit'; readonly from: Target; readonly count: number }
  | { readonly kind: 'adjacent'; readonly to: Target; readonly distance?: number }
  | ({ readonly kind: 'extension' } & ExtensionCall);

export type Resource =
  | { readonly kind: 'energy' | 'entityBP' | 'teamBP' }
  | { readonly kind: 'special'; readonly key: string };

export type Expression =
  | { readonly kind: 'literal'; readonly value: Scalar }
  | { readonly kind: 'var'; readonly scope: Scope; readonly name: string; readonly scopeTarget?: Target }
  | { readonly kind: 'entityVariable'; readonly target: Target; readonly name: string }
  | { readonly kind: 'stat'; readonly target: Target; readonly stat: Stat }
  | { readonly kind: 'entityValue'; readonly target: Target; readonly field: EntityValueField }
  | { readonly kind: 'resource'; readonly target: Target; readonly resource: Resource }
  | { readonly kind: 'count'; readonly target: Target }
  | { readonly kind: 'random' }
  | EventValue
  | ({ readonly kind: 'extension' } & ExtensionCall)
  | { readonly kind: 'negate'; readonly value: Expression }
  | { readonly kind: 'binary'; readonly op: '+' | '-' | '*' | '/' | 'min' | 'max'; readonly left: Expression; readonly right: Expression };

export type Predicate =
  | { readonly kind: 'compare'; readonly op: 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte'; readonly left: Expression;
      readonly right: Expression; readonly valueType?: 'number' }
  | { readonly kind: 'hasTarget'; readonly target: Target }
  | { readonly kind: 'hasModifier'; readonly target: Target; readonly modifier: string }
  | { readonly kind: 'phase'; readonly phase: string }
  | { readonly kind: 'eventType'; readonly event: EventType }
  | { readonly kind: 'event'; readonly ids: Readonly<Partial<Pick<BattleEvent, 'actor' | 'attacker' | 'target' | 'skillId' | 'abilityId' | 'modifierId'>>> }
  | { readonly kind: 'isEventTarget' | 'isEventActor'; readonly target: Target }
  | { readonly kind: 'all' | 'any'; readonly predicates: readonly Predicate[] }
  | { readonly kind: 'not'; readonly predicate: Predicate }
  | ({ readonly kind: 'extension' } & ExtensionCall);

export interface Call {
  readonly actor?: Target;
  readonly targets?: Target;
  readonly ability?: string;
  readonly skill?: string;
  readonly args?: Readonly<Record<string, Expression>>;
}

export interface InsertOptions {
  readonly priority?: number;
  readonly precheck?: Predicate;
  readonly activate?: Predicate;
  readonly onCancel?: readonly Task[];
}

export type Task = (
  | { readonly type: 'attack'; readonly target: Target; readonly attacker?: Target; readonly hits: readonly HitDefinition[];
      readonly element?: string; readonly category?: string }
  | { readonly type: 'damage' | 'heal'; readonly target: Target; readonly amount: Expression }
  | { readonly type: 'shield'; readonly target: Target; readonly amount: Expression; readonly ownedByModifier?: boolean }
  | { readonly type: 'applyStatus'; readonly target: Target; readonly modifier: string; readonly chance: Expression }
  | { readonly type: 'toughness'; readonly target: Target; readonly amount: Expression }
  | { readonly type: 'resource'; readonly target: Target; readonly resource: Resource; readonly delta: Expression }
  | { readonly type: 'exchangeResources'; readonly changes: readonly { readonly target: Target; readonly resource: Resource; readonly delta: Expression }[] }
  | { readonly type: 'resizeResource'; readonly target: Target; readonly resource: Resource; readonly capacity: Expression }
  | { readonly type: 'advance'; readonly target: Target; readonly fraction: Expression }
  | { readonly type: 'addModifier'; readonly target: Target; readonly modifier: string; readonly ownedByModifier?: boolean; readonly source?: Target }
  | { readonly type: 'removeModifier'; readonly target: Target; readonly modifier: string; readonly onlyFromActor?: boolean; readonly dispel?: boolean }
  | { readonly type: 'removeSelfModifier' }
  | { readonly type: 'declare' | 'set'; readonly scope: Scope; readonly name: string; readonly value: Expression;
      readonly scopeTarget?: Target; readonly valueType?: 'number' }
  | { readonly type: 'declareEntityVariable' | 'setEntityVariable'; readonly target: Target; readonly name: string;
      readonly value: Expression; readonly valueType?: 'number' }
  | { readonly type: 'if'; readonly predicate: Predicate; readonly then: readonly Task[]; readonly else?: readonly Task[] }
  | { readonly type: 'template'; readonly template: string; readonly args: Readonly<Record<string, Expression>>; readonly targets?: Target;
      readonly argumentType?: 'number' }
  | ({ readonly type: 'triggerAbility' } & Call)
  | ({ readonly type: 'insertAction' | 'insertAbility'; readonly saveAs?: string } & Call & InsertOptions)
  | { readonly type: 'cancelRequest'; readonly request: Expression }
  | { readonly type: 'setRequestPriority'; readonly request: Expression; readonly priority: Expression }
  | { readonly type: 'spawn'; readonly definition: string; readonly team?: Team; readonly saveAs?: string }
  | { readonly type: 'removeEntity'; readonly target: Target }
  | { readonly type: 'setPhase'; readonly phase: string }
  | { readonly type: 'setWave'; readonly wave: number }
  | ({ readonly type: 'extension' } & ExtensionCall)
) & { readonly sourceRef?: SourceRef };

export interface HitDefinition {
  readonly power: Expression;
  readonly toughness?: Expression;
  readonly multiplier?: Expression;
  readonly penetration?: Expression;
  readonly critical?: boolean;
}

export interface AbilityDefinition {
  readonly id: string;
  readonly sourceRef?: SourceRef;
  readonly tasks: readonly Task[];
  readonly variables?: Readonly<Record<string, Scalar>>;
  readonly parameters?: Readonly<Record<string, Scalar>>;
  readonly onEnter?: readonly Task[];
  readonly onComplete?: readonly Task[];
  readonly onCancel?: readonly Task[];
  readonly actorPolicy?: 'requiresActor' | 'committed';
}

export interface TaskListTemplate {
  readonly id: string;
  readonly sourceRef?: SourceRef;
  readonly parameters: readonly string[];
  readonly tasks: readonly Task[];
}

export interface ResourceAmount { readonly resource: Resource; readonly amount: number; readonly payer?: EntityId }
export interface SkillCost { readonly resource: Resource; readonly amount: number | Expression; readonly payer?: 'actor' | 'primary' }
export type SkillCosts = readonly (readonly SkillCost[])[];
export interface SkillDefinition {
  readonly id: string;
  readonly ability: string;
  readonly prepareAbility?: string;
  readonly kind: SkillKind;
  readonly target?: 'none' | 'ally' | 'enemy' | 'any';
  readonly targetCount?: { readonly min: number; readonly max: number };
  readonly costs?: SkillCosts;
  readonly costOverrides?: readonly { readonly when: Predicate; readonly costs: SkillCosts }[];
}

export interface ModifierTiming {
  readonly event: 'turnStarted' | 'turnEnded';
  readonly subject: 'owner' | 'source';
  readonly turn: 'natural' | 'insertAction' | 'any';
  readonly skill?: 'any' | 'nonUltimate';
}

export interface DamageHook {
  readonly priority?: number;
  readonly as: 'attacker' | 'defender';
  readonly when?: Predicate;
  readonly adjustment: { readonly kind: 'multiply' | 'add'; readonly value: Expression } | { readonly kind: 'prevent' };
}

export interface ModifierDefinition {
  readonly id: string;
  readonly stacking?: 'independent' | 'refresh' | 'stack' | 'ignore' | 'uniqueOwner';
  readonly maxStacks?: number;
  readonly duration?: number;
  readonly timing?: ModifierTiming;
  readonly categories?: readonly string[];
  readonly onCreate?: readonly Task[];
  readonly onStack?: readonly Task[];
  readonly onRefresh?: readonly Task[];
  readonly onDestroy?: readonly Task[];
  readonly stats?: Readonly<Partial<Record<Stat, number>>>;
  readonly flags?: readonly Flag[];
  readonly variables?: Readonly<Record<string, Scalar>>;
  readonly callbacks?: readonly Callback[];
  readonly damageHooks?: readonly DamageHook[];
}

export interface Callback {
  readonly event: Exclude<EventType, 'battleEnded'>;
  readonly priority?: number;
  readonly variables?: Readonly<Record<string, Scalar>>;
  readonly when?: Predicate;
  readonly tasks: readonly Task[];
}

export interface ResourcePool { value: number; max: number }
export interface EntityDefinition {
  readonly id: string;
  readonly kind: EntityKind;
  readonly team: Team;
  readonly hp?: number;
  readonly toughness?: number;
  readonly stats?: Readonly<Partial<Record<Stat, number>>>;
  readonly weaknesses?: readonly string[];
  readonly resistances?: Readonly<Record<string, number>>;
  readonly position?: number;
  readonly energy?: Readonly<ResourcePool>;
  readonly entityBP?: Readonly<ResourcePool>;
  readonly special?: Readonly<Record<string, Readonly<ResourcePool>>>;
  readonly variables?: Readonly<Record<string, Scalar>>;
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
  readonly baseStats: Readonly<Partial<Record<Stat, number>>>;
  readonly weaknesses?: readonly string[];
  readonly resistances?: Readonly<Record<string, number>>;
  readonly position?: number;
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
  readonly sourceAbilityId?: string;
  readonly parentId?: string;
  readonly categories: readonly string[];
  stacks: number;
  remaining?: number;
  readonly flags: readonly Flag[];
  readonly variables: Map<string, Scalar>;
  readonly callbacks: readonly Callback[];
}

export interface LegalAction {
  readonly skill: string;
  readonly kind: SkillKind;
  readonly targetMode: NonNullable<SkillDefinition['target']>;
  readonly targets: readonly EntityId[];
  readonly inputs: readonly ActionInput[];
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
  readonly args?: Readonly<Record<string, Scalar>>;
}

export interface TemplateInvocation {
  readonly id: string;
  readonly templateId: string;
  readonly parentId?: string;
  readonly call?: SourceRef;
  readonly definition?: SourceRef;
}

export interface ExecutionContext {
  readonly actor: EntityId;
  readonly attacker?: EntityId;
  readonly targets: readonly EntityId[];
  readonly actionId?: string;
  readonly executionId?: string;
  readonly parentExecutionId?: string;
  readonly skillId?: string;
  readonly abilityId?: string;
  readonly abilityStage?: 'preparation';
  readonly template?: TemplateInvocation;
  readonly modifierId?: string;
  readonly callbackId?: string;
  readonly callbackOwner?: EntityId;
  readonly callbackSource?: EntityId;
  readonly event?: BattleEvent;
  readonly hitTarget?: EntityId;
  readonly sourceRef?: SourceRef;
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
  readonly wave?: number;
  readonly teamBP?: Readonly<Partial<Record<Team, Readonly<ResourcePool>>>>;
}

export type Outcome = Team | 'draw';
export interface BattleState {
  readonly clock: number;
  readonly phase: string;
  readonly wave: number;
  readonly outcome?: Outcome;
  readonly window: SettlementWindow;
  readonly entities: readonly EntityInstance[];
  readonly entityVariables?: Readonly<Record<EntityId, Readonly<Record<string, Scalar>>>>;
  readonly modifiers: readonly (Omit<ModifierInstance, 'variables'> & { readonly variables: Readonly<Record<string, Scalar>> })[];
  readonly teamBP: Readonly<Record<Team, Readonly<ResourcePool>>>;
  readonly pendingRequests: readonly string[];
  readonly shields: Readonly<Record<EntityId, readonly import('./resolution.js').ShieldLayer[]>>;
}

export type ExecutionStatus = 'completed' | 'interrupted';
export interface EventPayloads {
  battleStarted: object;
  actionPreparing: { kind: RequestKind };
  skillTargetsSelected: object;
  skillPreparationStarted: { ability: string };
  skillPreparationEnded: { ability: string; status: ExecutionStatus };
  actionInterrupted: { reason: string };
  abilityCancelled: { reason: string };
  battleEnded: { outcome: Outcome };
  clockAdvanced: { elapsed: number };
  turnStarted: { kind: 'natural' | 'insertAction' };
  turnEnded: { kind: 'natural' | 'insertAction' };
  actionStarted: { kind: RequestKind };
  actionEnded: { kind: RequestKind; status: ExecutionStatus };
  skillStarted: object;
  skillEnded: { status: ExecutionStatus };
  abilityStarted: object;
  abilityEnded: object;
  attackStarted: { hits: number };
  attackEnded: { hits: number };
  hitStarted: { index: number };
  hitEnded: { index: number };
  damageProposed: { amount: number; power: number; critical: boolean; element?: string };
  damage: { amount: number; absorbed: number; critical?: boolean; element?: string };
  receivedAttack: { hits: number; element?: string };
  statusAttempted: { definitionId: string; landed: boolean; probability: number };
  healed: { amount: number };
  shieldChanged: { value: number; delta: number; ownerId?: string };
  toughnessChanged: { value: number; delta: number };
  broken: object;
  resourceChanged: {
    resource: Resource; team?: Team; value: number; delta: number;
    reason: 'payment' | 'task' | 'resize' | 'refund' | 'exchange';
    poolKey: string; requested: number; before: number; previousMax: number; max: number;
  };
  actionAdvanced: { remaining: number; delta: number };
  modifierAdded: { definitionId: string; stacks: number };
  modifierRefreshed: { definitionId: string; stacks: number };
  modifierStacked: { definitionId: string; stacks: number };
  modifierRemoved: { definitionId: string; reason: 'task' | 'expired' | 'removed' | 'death' | 'dispelled' | 'parentRemoved' };
  entitySpawned: { definitionId: string };
  entityDied: object;
  entityRemoved: object;
  phaseChanged: { from: string; to: string };
  waveChanged: { from: number; to: number };
  requestQueued: { kind: ActionRequest['kind'] };
  requestStarted: { kind: ActionRequest['kind'] };
  requestCompleted: { kind: ActionRequest['kind']; status: ExecutionStatus };
  requestCancelled: { kind: ActionRequest['kind']; reason: string };
}

export type EventType = keyof EventPayloads;
type ScalarKey<T> = { [K in keyof T & string]-?: NonNullable<T[K]> extends Scalar ? K : never }[keyof T & string];
type ScalarPath<T> = ScalarKey<T> | {
  [K in keyof T & string]-?: NonNullable<T[K]> extends object ? `${K}.${ScalarKey<NonNullable<T[K]>>}` : never
}[keyof T & string];
export type EventValue = {
  [K in EventType]: { readonly kind: 'eventValue'; readonly event: K; readonly field: ScalarPath<EventPayloads[K]> }
}[EventType];
export interface EventIdentity {
  readonly id: string;
  readonly time: number;
  readonly actor?: EntityId;
  readonly attacker?: EntityId;
  readonly target?: EntityId;
  readonly targets?: readonly EntityId[];
  readonly causeId?: string;
  readonly actionId?: string;
  readonly executionId?: string;
  readonly parentExecutionId?: string;
  readonly skillId?: string;
  readonly abilityId?: string;
  readonly abilityStage?: 'preparation';
  readonly template?: TemplateInvocation;
  readonly modifierId?: string;
  readonly requestId?: string;
  readonly callbackId?: string;
  readonly attackId?: string;
  readonly hitId?: string;
  readonly sourceRef?: SourceRef;
}
export type BattleEvent = {
  [K in EventType]: EventIdentity & { readonly type: K; readonly data: Readonly<EventPayloads[K]> }
}[EventType];

export type StepResult =
  | { readonly kind: 'progress' }
  | { readonly kind: 'input'; readonly actor: EntityId }
  | { readonly kind: 'finished'; readonly outcome: Outcome }
  | { readonly kind: 'stalled' };
