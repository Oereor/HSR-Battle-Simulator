import type { Aggregation } from '../stat/aggregation.js';
import type { EnergyGainTrace, EnergyRecoverySettlement } from './energy.js';
import type { BreakDamageResult } from '../damage/break.js';
import type { BreakOrigin } from './break.js';
import type { DamageKind, DamageResult } from '../damage/types.js';
import type { EntityStatSeed, LiveContribution, ResolvedContribution, StatBreakdown, StatKey, StatRead, StatView } from '../stat/types.js';
import type { InspectionContribution, InspectionEffect } from './inspection.js';

export type Element = 'physical' | 'fire' | 'ice' | 'thunder' | 'wind' | 'quantum' | 'imaginary';
export type Team = 'ally' | 'enemy' | 'neutral';
export type SkillCategory = 'elation' | 'basic' | 'skill' | 'ultimate' | 'followUp' | 'extra' | 'technique';
export type InsertKind = 'followUp' | 'ultimate' | 'extra' | 'extraAction' | 'ability' | 'recast';
export type RequestPriority = 'phaseChange' | 'reaction' | 'chain' | 'standard' | 'afterUltimate';
export type RequestStage = 'queued' | 'preparing' | 'targeting' | 'executing' | 'completed' | 'cancelled';
export type RequestWindow = 'open' | 'actionEnd' | 'waveEnd' | { readonly afterAttack: string };
export type Mode = 'seeded' | 'observed';

export interface EntityDefinition {
  readonly avatarId?: number;
  readonly monsterId?: number;
  readonly path?: string;
  readonly element?: Element;
  /** A selectable damage receiver whose HP belongs to another entity. */
  readonly hpOwner?: string;
  readonly phaseEntryAgRatio?: number;
  /** One-shot follower on the first owner slot and every interval thereafter, per phase. */
  readonly actionFollower?: { readonly entity: string; readonly interval: number };
  readonly phaseHp?: readonly number[];
  readonly id: string;
  readonly name: string;
  readonly profile: string;
  readonly team: Team;
  readonly slot: number;
  readonly position?: number;
  // Allied units retain their formation position after death unless they release it explicitly.
  readonly occupiesAfterDeath?: boolean;
  readonly occupiesFormation?: boolean;
  readonly selectable?: boolean;
  readonly level: number;
  readonly stats: EntityStatSeed['stats'];
  readonly toughness?: number;
  readonly initialToughness?: number;
  readonly toughnessLocked?: boolean;
  readonly immuneToDebuffs?: boolean;
  readonly immuneToControl?: boolean;
  readonly elite?: boolean;
  readonly debuffRes?: Readonly<Record<string, number>>;
  readonly breakEffectResistance?: Readonly<Partial<Record<Element, number>>>;
  readonly breakEffectImmunities?: readonly Element[];
  readonly weaknesses?: readonly Element[];
  readonly resistances?: Readonly<Partial<Record<Element, number>>>;
  readonly energyMax?: number;
  readonly panelEnergyMax?: number;
  readonly energyOwner?: 'summoner';
  readonly initialEnergy?: number;
  readonly natural?: boolean;
  readonly battleEvent?: boolean;
  /** Assist events schedule actions, while dummy characters can take character effects. */
  readonly battleEventType?: 'assist' | 'dummy';
  readonly trackEnergyOverflow?: boolean;
  /** Natural action gauge on wave change. Retained actors reset unless explicitly preserved. */
  readonly waveProgress?: 'reset' | 'preserve';
  readonly naturalActionResource?: string;
  readonly enemyOccurrence?: string;
  /** Causal provenance, including summons that survive their source. */
  readonly summonSource?: string;
  readonly summonGeneration?: number;
  /** The entity whose final death immediately cleans up this dependent. */
  readonly summoner?: string;
  readonly initialAgRatio?: number;
}

export type EntityLifecycle = 'alive' | 'depleted' | 'limbo' | 'dead' | 'departed';
export type AliveMask = 'alive' | 'aliveOrLimbo';

export interface EntityState {
  readonly unselectable?: boolean;
  readonly paymentSequence?: number;
  readonly weaknessBroken?: boolean;
  readonly extraToughness?: import('./toughness.js').ExtraToughness;
  readonly definition: EntityDefinition;
  readonly hp: number;
  readonly maxHp: number;
  readonly lifecycle: EntityLifecycle;
  /** Compatibility projection of lifecycle === 'departed'. */
  readonly departed?: boolean;
  /** Independent effects keeping this living instance out of ordinary field participation. */
  readonly temporaryDepartures?: readonly string[];
  /** Current link for effects that act on another unit and its associated actions. */
  readonly actionAssociation?: string;
  readonly toughness: number;
  readonly toughnessLocked?: boolean;
  readonly energy: number;
  readonly ag: number;
  readonly turns: number;
  readonly substituteTurns?: number;
  readonly counters: Readonly<Record<string, number>>;
  readonly phase?: number;
}

export interface Lifetime {
  readonly entity: string;
  readonly turns: number;
  readonly firstTurn?: number;
  readonly boundary?: 'start' | 'end';
}

export interface Modifier {
  /** Pending markers expire after the final wave's requests have drained. */
  readonly clearOnFinalWave?: boolean;
  readonly implant?: Element;
  readonly ignoreWeakness?: number;
  readonly dot?: boolean;
  /** Targets may convert eligible potential even before the first break. */
  readonly allowPreBreak?: boolean;
  /** Distinct instances in this holder-local group replace each other. */
  readonly stacking?: { readonly policy: 'replace'; readonly group: string };
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly holder: string;
  readonly source: string;
  readonly parent?: string;
  readonly visible?: false;
  readonly inspection?: Pick<InspectionEffect, 'kind' | 'description' | 'recipients'>;
  readonly lifetime?: Lifetime;
  readonly stacks?: number;
  readonly blocksAction?: boolean;
  /** Leaves the actor available for explicitly scheduled actions while suspending their natural slot. */
  readonly blocksNaturalAction?: boolean;
  readonly autoTargetPriority?: 'higher' | 'lower';
  readonly immuneToControl?: boolean;
  readonly dispellable?: false;
  readonly breakEffect?: BreakOrigin;
  readonly reviveRatio?: number;
  /** Consume a charge on the modifier source before settling the protected defeat. */
  readonly sharedRevive?: { readonly counter: string; readonly limit: number };
  /** Runs on the first lethal attack hit, before death removes the target's statuses. */
  readonly beforeLethalHit?: (view: BattleView, attacker: string) => readonly Effect[];
  readonly hpFloorRatio?: number;
  readonly rememberOnDeath?: true;
  readonly lethalDamageTransfer?: {
    readonly receiver: string;
    readonly floor: number;
    readonly multiplier: number;
  };
  readonly hpRecoveryBlockedRatio?: number;
  /** Additive penalty to healing received from another owner. */
  readonly externalHealingReduction?: number;
  /** Block recovery from allied damage, retaining at most carryLimit across phases. */
  readonly damageSuppression?: { readonly fraction: number; readonly carryLimit: number };
  /** Last-phase rescue at the attack boundary. Once active, convert damage into additional HP loss. */
  readonly repeatRecovery?: {
    readonly threshold: number; readonly normal: number; readonly elation: number;
    readonly single: number; readonly multiple: number; readonly interrupt: boolean;
    readonly phase?: number;
    readonly originalMaxHp?: number; readonly pendingAttack?: string;
  };
  readonly hpShield?: number;
  readonly unselectable?: boolean;
  readonly damageTaken?: TargetDamageAdjustment;
  readonly damageDealt?: {
    readonly aggregation?: DamageAggregation<'penetration' | 'original'>;
    readonly categories?: readonly SkillCategory[];
    readonly penetration?: number;
    readonly original?: number;
  };
  readonly values?: Readonly<Record<string, number>>;
  readonly resolved?: readonly ResolvedContribution[];
  readonly live?: readonly LiveContribution[];
  readonly listeners?: readonly Listener[];
  /** Runs for damage credited to this holder, after the source hit's callbacks. */
  readonly damageSettled?: (detail: BattleDamageTrace, view: BattleView) => readonly Step[];
  readonly onRemove?: (event: Fact, view: BattleView) => readonly Effect[];
}

export type ModifierReference = Pick<Modifier, 'key' | 'holder' | 'source'>;

export interface Request {
  readonly dedupeKey?: string;
  readonly targetPolicy?: { readonly original?: string; readonly fallback: 'abort' | 'first' | 'random' };
  readonly acrossWave?: 'retain' | 'cancel';
  readonly kind: InsertKind;
  readonly actor: string;
  readonly label: string;
  readonly steps?: readonly Step[];
  readonly skill?: string;
  readonly phase?: RequestWindow;
  readonly scope?: 'attached';
  readonly priority?: Exclude<RequestPriority, 'phaseChange'>;
  readonly actorPolicy?: 'ready' | 'living' | 'present';
  readonly eligible?: (view: BattleView) => boolean;
  readonly onCancel?: readonly Effect[];
  readonly exclusive?: boolean;
  readonly interruptBeforeStart?: boolean;
  readonly observeAbilityStart?: true;
  readonly holderModifiers?: readonly ModifierReference[];
}

export interface PendingRequest {
  readonly dedupeKey?: string;
  readonly skill?: string;
  readonly id: string;
  readonly kind: InsertKind;
  readonly actor: string;
  readonly label: string;
  readonly cause: string;
  readonly sequence: number;
  readonly stage: RequestStage;
  readonly phase: RequestWindow;
  readonly priority: RequestPriority;
  readonly context?: ExecutionContext;
}

export interface BattleView {
  readonly revision: number;
  readonly av: number;
  readonly cycle: number;
  readonly wave?: number;
  readonly phase?: number;
  readonly fieldResources?: Readonly<Record<string, number>>;
  readonly entities: readonly EntityState[];
  readonly modifiers: readonly Modifier[];
  readonly points: number;
  readonly pointLimit: number;
  readonly enemyCapacity?: number;
  readonly active?: string;
  readonly requests: readonly PendingRequest[];
  stat(entity: string, stat: StatKey, view?: StatView): number;
  explain(ref: StatRead): StatBreakdown;
}

export interface Fact {
  /** Source affiliation at publication, retained when the source later leaves the field. */
  readonly sourceTeam?: Team;
  /** Effect identity when it differs from the actor who caused the fact. */
  readonly effectSource?: string;
  readonly excludeFromTotal?: boolean;
  readonly gain?: EnergyGainTrace;
  readonly energyRecovery?: EnergyRecoverySettlement;
  readonly skillTargeting?: AbilityTargets & { readonly timing: 'beforeUse' | 'duringUse' };
  readonly actionAssociation?: { readonly previous?: string; readonly current?: string };
  readonly id: string;
  readonly revision: number;
  readonly cause: string;
  readonly kind: 'compoundEnded' | 'battleStarted' | 'turnStarted' | 'turnEnded' | 'ultimatePrepared' | 'insertAbilityStarted' | 'skillStarted' | 'skillEnded' |
    'skillTargetsResolved' | 'actionAssociationChanged' | 'attackEnded' | 'damage' | 'fixedDamage' | 'pointsSpent' | 'pointsGained' |
    'energyChanged' | 'energyOverflow' | 'energyRecovery' | 'hpChanged' | 'healed' |
    'modifierAdded' | 'modifierChanged' | 'modifierRemoved' | 'entitySpawned' | 'entityDied' | 'toughnessBroken' | 'toughnessRecoveryDelayed' |
    'requestEnqueued' | 'requestCancelled' | 'extraTurnStarted' | 'extraTurnEnded' | 'entityDeparted' | 'entityTemporarilyDeparted' | 'entityReturned' | 'toughnessChanged' | 'agChanged' | 'timelineAdjusted' | 'actionStarted' | 'actionCompleted' | 'actionSkipped' | 'resourceChanged' |
    'waveClearing' | 'waveStarted' | 'phaseStarted' | 'phaseDepleted' | 'cycleStarted';
  readonly actor?: string;
  readonly target?: string;
  readonly targets?: readonly string[];
  readonly category?: SkillCategory;
  /** Additional qualification for attackEnded and damage facts only. */
  readonly categoryAliases?: readonly SkillCategory[];
  readonly skill?: string;
  readonly skillName?: string;
  readonly request?: string;
  readonly attack?: string;
  readonly action?: string;
  readonly turn?: string;
  readonly batch?: string;
  readonly context?: ExecutionContext;
  readonly toughnessRecords?: readonly ToughnessRecord[];
  readonly dotSources?: readonly string[];
  readonly holderModifiers?: readonly ModifierReference[];
  readonly breakLayer?: 'normal' | 'extra';
  readonly damageId?: string;
  readonly element?: Element;
  readonly amount?: number;
  readonly nominalAmount?: number;
  readonly hp?: HpChange;
  readonly payment?: Payment;
  readonly resource?: { readonly key: string; readonly before: number; readonly after: number; readonly requested: number; readonly reason?: string };
  readonly reason?: string;
  readonly modifier?: Modifier;
}

export interface HpChange {
  readonly includeInTotal?: boolean;
  readonly kind: 'damage' | 'fixedDamage' | 'damageTransfer' | 'cost' | 'healing' | 'maxHp' | 'convertedLoss' | 'recoveryLimit' | 'adjustment' | 'synchronization' | 'summonerDeath';
  readonly before: number;
  readonly after: number;
  readonly requested: number;
  readonly overflow?: number;
  readonly absorbed?: number;
}

export interface Listener {
  readonly originPath?: string;
  /** Factory-bound inputs captured by callbacks. */
  readonly inputKey?: string;
  /** Claim only nonempty reactions in this attack. Omit for per-event listeners. */
  readonly onceStepsPerAttack?: (event: Fact) => { source: string; effect: string; target?: string };
  readonly oncePerAttack?: (event: Fact) => { source: string; effect: string; target?: string };
  readonly kind: Fact['kind'];
  readonly ownerMask?: AliveMask;
  readonly priority?: number;
  readonly run: (event: Fact, view: BattleView) => readonly Effect[];
  /** Resolve an immediate reaction within the current execution boundary after the fact is dispatched. */
  readonly steps?: (event: Fact, view: BattleView) => readonly Step[];
}

export interface ActionOrderRelation { readonly before: string; readonly after: string }

export interface NaturalActionGroup {
  readonly remainingAV: number;
  readonly actions: readonly { readonly id: string; readonly entity: string; readonly effectiveSpeed: number;
    readonly eligible: boolean }[];
  readonly relations: readonly ActionOrderRelation[];
  readonly candidates: readonly string[];
}

interface TimelineTarget { readonly entity: string; readonly ratio: number }

interface ActionAdjustmentOptions {
  readonly order?: readonly ActionOrderRelation[];
  readonly adjustCurrentTurn?: true;
  /** Apply to explicitly targeted, temporarily departed units without restoring their action slots. */
  readonly includeTemporarilyDeparted?: true;
}

export type TimelineAdjustment =
  | ({ readonly kind: 'advanceBatch'; readonly targets: readonly TimelineTarget[] } & ActionAdjustmentOptions)
  | ({ readonly kind: 'setActionReady'; readonly targets: readonly { readonly entity: string }[] } & ActionAdjustmentOptions)
  | { readonly kind: 'breakDelay'; readonly targets: readonly TimelineTarget[]; readonly reason: 'base' | 'quantum' | 'imaginary' }
  | { readonly kind: 'thawAdvance'; readonly targets: readonly TimelineTarget[] };

export interface Substitute {
  readonly key: string;
  readonly priority: 'first' | 'last';
  readonly sequence: number;
}

export interface Payment {
  readonly key: string;
  readonly ordinary: number;
  readonly substituted: number;
  readonly sequence: number;
}

export type Effect =
  | { readonly kind: 'extraToughness'; readonly entity: string; readonly layer: import('./toughness.js').ExtraToughness | null }
  | { readonly kind: 'substituteTurn'; readonly entity: string }
  | { readonly kind: 'points'; readonly amount: number; readonly actor?: string; readonly substitute?: Substitute }
  | { readonly kind: 'pointLimit'; readonly amount: number }
  | { readonly kind: 'energy'; readonly gain?: EnergyGainTrace; readonly entity: string; readonly amount: number; readonly source?: string }
  | { readonly kind: 'skillTargeting'; readonly actor: string; readonly selection: NonNullable<Fact['skillTargeting']> }
  | { readonly kind: 'associateAction'; readonly entity: string; readonly partner: string | null }
  | { readonly kind: 'fieldResource'; readonly reason?: string; readonly floor?: number; readonly key: string; readonly amount: number; readonly source?: string }
  | { readonly kind: 'clearCounter'; readonly entity: string; readonly key: string }
  | { readonly kind: 'counter'; readonly entity: string; readonly key: string; readonly amount: number;
      readonly set?: boolean; readonly initial?: number; readonly min?: number; readonly max?: number; readonly resource?: { readonly source?: string } }
  | { readonly kind: 'heal'; readonly source: string; readonly target: string; readonly amount: number;
      readonly effectSource?: string;
      /** Omit for already resolved HP restoration. Base heals read both rates at settlement. */
      readonly scaling?: 'base'; readonly bonus?: number }
  | { readonly kind: 'adjustHp'; readonly includeInTotal?: boolean; readonly source: string; readonly target: string; readonly amount: number }
  | { readonly kind: 'syncHp'; readonly source: string; readonly target: string }
  | { readonly kind: 'loseHp'; readonly source: string; readonly target: string; readonly amount: number;
    readonly floor?: number; readonly consumeShield?: boolean }
  | { readonly kind: 'fixedDamage'; readonly includeOverkill?: boolean; readonly excludeFromTotal?: boolean; readonly source: string; readonly target: string; readonly amount: number; readonly element?: Element }
  | { readonly kind: 'modifier'; readonly modifier: Modifier; readonly targetMask?: AliveMask;
      /** Add hpShield to this live modifier identity, limited by this application's cap. */
      readonly shieldStackCap?: number }
  | { readonly kind: 'removeModifier'; readonly id: string; readonly reason: string }
  | TimelineAdjustment
  | { readonly kind: 'depart'; readonly entity: string; readonly reason: string }
  | { readonly kind: 'temporarilyDepart' | 'returnToBattle'; readonly entity: string; readonly key: string }
  | { readonly kind: 'restoreToughness'; readonly entity: string }
  | { readonly kind: 'lockToughness'; readonly entity: string; readonly locked: boolean }
  | { readonly kind: 'depleteToughness'; readonly entity: string; readonly source: string }
  | { readonly kind: 'spawn'; readonly entity: EntityDefinition; readonly ratio?: number }
  | { readonly kind: 'enqueue'; readonly request: Request }
  | { readonly kind: 'cancelRequest'; readonly id: string; readonly reason: string }
  | { readonly kind: 'unsupported'; readonly reason: string };

export interface Hit {
  readonly aggregation?: DamageAggregation<'original' | 'boosts' | 'vulnerabilities' | 'defenseIgnore' | 'penetration' | 'critDamage'>;
  /** Overrides display semantics for mixed attacks, without changing hit targets. */
  readonly presentation?: AttackPresentation;
  readonly elation?: { readonly skillMultiplier: number; readonly effectivePunchline: number; readonly statSource?: string };
  readonly targets: readonly string[];
  readonly randomTarget?: { readonly label: string; readonly options: (view: BattleView, previous?: string) => readonly Option[] };
  readonly scaling?: { readonly stat: StatKey; readonly ratio: number; readonly entity?: string };
  readonly original?: readonly number[];
  readonly flat?: number;
  /** Preserve the base and explicit original multipliers for native base-damage attacks. */
  readonly baseDamageOnly?: boolean;
  readonly toughness?: number;
  readonly fixedToughness?: boolean;
  readonly ignoreWeakness?: number;
  readonly crit?: boolean;
  readonly boosts?: number;
  readonly vulnerabilities?: number;
  readonly defenseIgnore?: number;
  readonly penetration?: number;
  readonly critDamage?: number;
  readonly energyOnHit?: number;
  readonly nonlethal?: boolean;
  readonly after?: (view: BattleView, target: string) => readonly Step[];
}

export interface DamageEstimate {
  readonly status: 'calibrated' | 'extrapolated';
  readonly scenario: string;
  readonly source: string;
  readonly factor: number;
  readonly basis: string;
}

/** Read-only skill targeting semantics. Absence of primary explicitly permits attacks without one. */
export interface AttackPresentation {
  readonly pattern: 'single' | 'blast' | 'aoe' | 'bounce';
  readonly primary?: string;
}

export interface Attack {
  readonly skillId?: number;
  /** Display only. Never consumed by targeting, damage calculation or scheduling. */
  readonly presentation?: AttackPresentation;
  /** Overrides only damage classification, never attack hooks or scheduling. */
  readonly damageCategory?: SkillCategory;
  /** Additional qualifications of the attack and its damage. The original categories survive. */
  readonly categoryAliases?: readonly SkillCategory[];
  readonly estimate?: DamageEstimate;
  readonly actor: string;
  readonly label: string;
  readonly category: SkillCategory;
  readonly element: Element;
  readonly hits: readonly Hit[];
  readonly damageKind?: DamageKind;
  readonly trueDamage?: boolean;
  /** Successful implants from a separate entry callback belonging to this attack. */
  readonly entryImplants?: readonly string[];
  readonly followUpTarget?: string;
  readonly allowDefeatedSource?: boolean;
  /** Damage attached to a hit may finish resolving even if that hit depleted its target. */
  readonly allowDepletedTarget?: boolean;
  /** Settle defeats after the segment's hits and any attached damage callbacks. */
  readonly deferDefeat?: boolean | 'chain';
  /** Segments share an attack until the action finishes or a chainEnd segment lands. */
  readonly completion?: 'action' | 'chainEnd';
}

export interface Option {
  readonly weight?: number;
  readonly id: string;
  readonly label: string;
}

export interface CompoundProgress {
  readonly id: string;
  readonly completed: readonly string[];
  readonly damage: number;
  readonly hpLoss: number;
  readonly currentDamage: () => number;
}

export interface CompoundAction {
  readonly kind: 'compound';
  readonly label: string;
  readonly members: readonly { readonly actor: string; readonly skill: string }[];
  readonly finish: (view: BattleView, progress: CompoundProgress) => readonly Step[];
}

export type Step = Effect | CompoundAction
  | { readonly kind: 'selfBreak'; readonly target: string; readonly element: Element }
  | { readonly kind: 'breakDamage'; readonly actor: string; readonly target: string; readonly element: Element; readonly ratio: number }
  | { readonly kind: 'exitBreak'; readonly target: string }
  | { readonly kind: 'activateUltimates'; readonly source: string }
  | { readonly kind: 'skillUse'; readonly use: SkillUse }
  | { readonly kind: 'compute'; readonly originPath?: string; readonly run: (view: BattleView) => readonly Step[] }
  | { readonly kind: 'batch'; readonly effects: readonly Effect[] }
  | { readonly kind: 'attack'; readonly attack: Attack }
  | { readonly kind: 'jointAttack'; readonly label: string; readonly attacks: readonly Attack[] }
  | { readonly kind: 'call'; readonly label: string; readonly steps: readonly Step[]; readonly exclusive?: boolean }
  | { readonly kind: 'chance'; readonly label: string; readonly probability: (view: BattleView) => number;
      readonly success: (view: BattleView) => readonly Step[]; readonly failure?: (view: BattleView) => readonly Step[] }
  | { readonly kind: 'choose'; readonly label: string; readonly input: 'player' | 'random';
      readonly ultimateWindow?: 'interrupt';
      readonly stageChoice?: true;
      readonly options: (view: BattleView) => readonly Option[]; readonly select: (id: string, view: BattleView) => readonly Step[];
      readonly onEmpty?: (view: BattleView) => readonly Step[] };

export type GameplaySkillType = SkillCategory | 'servant';

/** Resolved Ability targets. Hit lists and effect recipients have their own events. */
export interface AbilityTargets {
  readonly ability: string;
  readonly primary: readonly string[];
  readonly secondary?: readonly string[];
}

type ResolveAbilityTargets = (view: BattleView, actor: string, selected?: string) => AbilityTargets;

export interface Skill {
  /** Explicit lookup for associated units without a player skill row. */
  readonly targetRuleId?: number;
  /** Reserve ultimates through settlement only when the party observes target selection. */
  readonly holdWhenObserved?: boolean;
  readonly insertOnly?: boolean;
  readonly targetSelection?: 'random';
  readonly gameplayType?: GameplaySkillType;
  readonly id: string;
  readonly name: string;
  readonly category: SkillCategory;
  readonly legal?: (view: BattleView, actor: string) => boolean;
  /** Selection policy for enemy turns. Skill and target legality are checked separately. */
  readonly ai?: {
    readonly when: (view: BattleView, actor: string) => boolean;
    readonly priority?: number;
    /** A fixed sequence also constrains steering and revalidation. */
    readonly required?: boolean;
    readonly transition?: { readonly key: string; readonly next: (view: BattleView, actor: string) => number };
  };
  readonly enemyAi?: (view: BattleView, actor: string) => boolean;
  readonly targets?: (view: BattleView, actor: string) => readonly Option[];
  readonly abilityTargets?: ResolveAbilityTargets;
  /** Hold external ultimate reservations until the skill finishes settling. */
  readonly holdUltimateReservation?: true;
  readonly plan: (view: BattleView, actor: string, target?: string, compound?: CompoundProgress) => readonly Step[];
  readonly energyCost?: number;
  /** Skill plans such as a manually extended chain submit each use themselves. */
  readonly managesUses?: boolean;
  readonly pay?: (view: BattleView, actor: string) => readonly Step[];
  readonly copyable?: boolean;
}

export interface SkillUse {
  /** Configured gameplay classification. Defaults to the action category for ordinary skills. */
  readonly gameplayType?: GameplaySkillType;
  readonly actor: string;
  readonly skill: string;
  readonly category: SkillCategory;
  readonly target?: string;
  readonly abilityTargets?: ResolveAbilityTargets;
  readonly holdUltimateReservation?: true;
  /** Snapshot of declared targets when this use starts, available to skill hooks. */
  readonly resolvedTargets?: AbilityTargets;
  readonly copied?: boolean;
  readonly automatic?: boolean;
  readonly copyable?: boolean;
  readonly pay?: (view: BattleView, actor: string) => readonly Step[];
  readonly execute: (view: BattleView, use: SkillUse) => readonly Step[];
}

export interface SkillCopy {
  readonly label: string;
  readonly begin: readonly Step[];
  readonly finish: (view: BattleView) => readonly Step[];
}

export interface SkillUseHook {
  readonly id: string;
  readonly copy?: (view: BattleView, use: SkillUse, owner: string) => SkillCopy | undefined;
  readonly before?: (view: BattleView, use: SkillUse, owner: string, context: ExecutionContext) => readonly Step[];
  readonly after?: (view: BattleView, use: SkillUse, owner: string, context: ExecutionContext) => readonly Step[];
}

export interface DamageHookContext {
  readonly attack: Attack;
  readonly target: string;
  readonly hit: Hit;
}

export interface AttackClassificationContext {
  readonly attack: Attack;
  /** Actual skill use of this actor in the current action, if any. */
  readonly use?: Pick<SkillUse, 'actor' | 'category' | 'target' | 'gameplayType'>;
}

export type DamageField = 'original' | 'boosts' | 'critRate' | 'critDamage' | 'effectivePunchlineDelta' |
  'vulnerabilities' | 'reductions' | 'defenseIgnore' | 'defenseReduction' | 'resistanceBoost' |
  'resistanceReduction' | 'penetration' | 'breakBoost' | 'superBreakBoost';
export type DamageAggregation<K extends DamageField = DamageField> = Readonly<Partial<Record<K, Aggregation>>>;

export interface DamageAdjustment {
  readonly aggregation?: DamageAggregation;
  readonly original?: readonly number[];
  readonly resistanceReduction?: number;
  readonly boosts?: number;
  readonly vulnerabilities?: number;
  readonly reductions?: number;
  readonly defenseIgnore?: number;
  readonly penetration?: number;
  readonly critDamage?: number;
  readonly critRate?: number;
  /** Punchline counted for this hit only. Does not grant or spend field resources. */
  readonly effectivePunchlineDelta?: number;
  readonly damageBuffer?: {
    readonly fraction: number;
    readonly capacity: number;
    readonly spend: (amount: number) => Effect;
  };
}

export interface TargetDamageAdjustment {
  readonly aggregation?: DamageAggregation<'resistanceReduction' | 'resistanceBoost' | 'vulnerabilities' | 'reductions'>;
  readonly element?: Element;
  readonly attackerTeam?: Team;
  readonly damageCategory?: SkillCategory;
  readonly resistanceBoost?: number;
  readonly resistanceReduction?: number;
  readonly vulnerabilities?: number;
  readonly reductions?: number;
}

export interface BreakDamageHookContext {
  readonly actor: string;
  readonly target: string;
  readonly element: Element;
  readonly kind: BreakDamageResult['kind'] | 'super-break';
  readonly layer?: 'normal' | 'extra';
  readonly attackerModifiers?: readonly Pick<Modifier, 'key' | 'source'>[];
}

export type BreakDamageHook = (context: BreakDamageHookContext, view: BattleView, owner: string) =>
  Pick<DamageAdjustment, 'aggregation' | 'original' | 'vulnerabilities' | 'reductions' | 'defenseIgnore' | 'penetration' | 'resistanceReduction'> &
  { readonly breakBoost?: number; readonly superBreakBoost?: number; readonly defenseReduction?: number };

export type DamageHook = (context: DamageHookContext, view: BattleView, owner: string) => DamageAdjustment;

export interface ToughnessRecord extends ToughnessTrace {
  readonly attack: string;
  readonly hit: number;
  readonly cause: string;
  readonly source: string;
  readonly target: string;
  readonly phase: number;
  readonly element: Element;

}

export interface Conversion {
  /** Lower orders resolve across all targets before the next source samples its multiplier. */
  readonly order?: number;
  readonly multiplierAtStart?: (view: BattleView) => number;
  readonly id: string;
  readonly scope: 'hit' | 'attack';
  readonly multiplier: number;
  readonly actor: string;
  readonly element: Element;
  readonly acceptsPreBreak: boolean;
  readonly coefficient: 'before' | 'settlement';
  readonly accepts?: (record: ToughnessRecord) => boolean;
}

export interface ClosingReduction {
  readonly source: string;
  readonly target: string;
  readonly element: Element;
  readonly amount: number;
  readonly fixed: boolean;
  readonly ignoreWeakness?: number;
  readonly targetMask?: AliveMask;
  readonly after?: readonly Effect[];
}

export interface ProfileBehavior {
  /** Identity of the declaration and its resolved bindings. */
  readonly inputKey?: string;
  readonly onNaturalStart?: (view: BattleView, owner: string) => readonly Step[];
  readonly preventCritical?: (attack: Attack, target: string, view: BattleView, owner: string) => boolean;
  /** Claim on first nonempty beforeHit for this owner and attack. */
  readonly beforeHitOnce?: string | ((target: string) => string);
  readonly beforeHit?: (context: DamageHookContext & { attackId: string }, view: BattleView, owner: string) => readonly Step[];
  readonly beforeBreakDamage?: (context: BreakDamageHookContext, view: BattleView, owner: string) => readonly Effect[];
  /** A nonempty reaction replaces one natural break recovery and its action. */
  readonly delayBreakRecovery?: (view: BattleView, owner: string, target: string) => readonly Step[];
  readonly closingReductions?: (attack: Attack, targets: readonly string[], view: BattleView, owner: string,
    attackId: string, implantedTargets: readonly string[]) => readonly ClosingReduction[];
  readonly conversions?: (attack: Attack, target: string, view: BattleView, owner: string,
    scope: Conversion['scope']) => readonly Conversion[];
  readonly inspection?: (owner: string, subject: string, view: BattleView) => InspectionContribution;
  readonly listeners?: (owner: string) => readonly Listener[];
  readonly attackCategoryAliases?: (context: AttackClassificationContext, view: BattleView, owner: string) =>
    readonly SkillCategory[];
  readonly hit?: DamageHook;
  readonly breakDamage?: BreakDamageHook;
  readonly skillUse?: readonly SkillUseHook[];
  readonly activateUltimate?: (view: BattleView, owner: string, source: string) => readonly Step[];
  readonly afterDamage?: (detail: BattleDamageTrace, attack: Attack, view: BattleView, owner: string) => readonly Step[];
  /** Once at full attack closure. Pending targets belong only to the current protected damage segment. */
  readonly afterAttackWhileDying?: boolean;
  readonly afterAttack?: (view: BattleView, attack: Attack, targets: readonly string[], owner: string,
    settlement: { readonly attackId: string; readonly implantedTargets: readonly string[]; readonly pendingDefeats: readonly string[] }) => readonly Step[];
}

export interface EntityProfile extends ProfileBehavior {
  /** Identity of the automatically inserted phase recovery ability. */
  readonly phaseRecovery?: { readonly id: string; readonly name: string };
  /** A turn-start request is the entire natural action. Its next gauge is immediately adjustable. */
  readonly naturalActionByRequest?: boolean;
  /** Only actors without natural turns may opt into a skill-driven duration clock. */
  readonly substituteTurnAfter?: GameplaySkillType;
  readonly id: string;
  readonly skills: readonly Skill[];
  readonly behaviors?: readonly (ProfileBehavior & { readonly id: string })[];
  readonly autoSelectSkill?: boolean;
}

export interface BattleDefinition {
  readonly configuration?: import('./opening.js').OpeningConfiguration;
  readonly scenarioKey?: string;
  readonly defeatBaseEnergy?: number;
  /** Factory-bound inputs captured by callbacks. */
  readonly inputKey?: string;
  readonly worldLevel?: number;
  readonly id: string;
  readonly version: string;
  readonly entities: readonly EntityDefinition[];
  readonly profiles: readonly EntityProfile[];
  readonly opening: readonly Step[];
  readonly points: number;
  readonly pointLimit: number;
  readonly enemySteering?: boolean;
  readonly enemyCapacity?: number;
  readonly nextWaves?: readonly BattleWave[];
  readonly nodeObjective?: import('./node-objective.js').NodeObjective;
  readonly stageTiming?: import('./timeline.js').StageTiming;
  /** Retain the old post-attack modifier update for versioned playback. */
  readonly legacyInactiveEntanglementRefresh?: boolean;
  /** Outcome reporting for a versioned Replay adapter with fixed execution semantics. */
  readonly reportedNodeObjective?: import('./node-objective.js').NodeObjective;
  /** Caller-imposed limit on cumulative AV. Actions at this AV may settle. */
  readonly nodeActionBudget?: number;
  readonly stopAfterWave?: number;
  readonly stopAfterPhase?: { readonly wave: number; readonly entity: string; readonly phase: number };
  readonly fieldListeners?: readonly Listener[];
}

export interface BattleWave {
  readonly entities: readonly EntityDefinition[];
  readonly opening?: readonly Step[];
}

export interface ExecutionContext {
  readonly compound?: string;
  readonly turn?: string;
  readonly turnActor?: string;
  readonly naturalTurn?: string;
  readonly naturalActor?: string;
  readonly action?: string;
  readonly parentAction?: string;
  readonly actionKind?: ActionKind;
  readonly actor?: string;
  readonly skill?: string;
  readonly skillUse?: {
    readonly id: string;
    readonly actor: string;
    readonly skill: string;
    readonly category: SkillCategory;
    readonly copied?: boolean;
    readonly automatic?: boolean;
  };
  readonly frame?: string;
  readonly parentFrame?: string;
  readonly position?: number;
  readonly attack?: string;
  readonly rootAttack?: string;
  readonly hit?: number;
  readonly request?: string;
  readonly requestKind?: InsertKind;
}

export interface InputWindow {
  readonly id: string;
  readonly kind: 'skill' | 'target' | 'decision' | 'enemy' | 'postAction';
  readonly label: string;
  readonly options: readonly Option[];
  readonly aiOptions?: readonly string[];
  readonly actor?: string;
  readonly origin: 'naturalSkill' | 'insertSkill' | 'ordinaryTarget' | 'chainTarget' | 'ultimateTarget' | 'observation' | 'postAction' | 'stageChoice';
  readonly ultimate: 'interrupt' | 'queue' | 'unavailable';
  readonly context: ExecutionContext;
  readonly ultimates?: readonly UltimateOption[];
}

export interface UltimateOption { readonly actor: string; readonly skill: string; readonly label: string }

export interface TraceEntry {
  readonly sequence: number;
  readonly revision: number;
  readonly av: number;
  readonly cause: string;
  readonly context: ExecutionContext;
  readonly kind: string;
  readonly label: string;
  readonly detail?: unknown;
}

export interface ToughnessTrace {
  readonly permission: readonly string[];
  readonly implants: readonly string[];
  readonly bypassSources: readonly string[];
  readonly matched: boolean;
  readonly ratio: number;
  readonly efficiency: number;
  readonly fixed: boolean;
  readonly brokenBefore: boolean;
  readonly brokenAfter: boolean;
  readonly extraBefore: number;
  readonly extraAfter: number;
  readonly extraApplied: number;
  readonly overflow: number;
  readonly reason: 'noBar' | 'noWeakness' | 'locked' | 'broken' | 'normal' | 'lethal';
  readonly before: number;
  readonly after: number;
  readonly base: number;
  readonly potential: number;
  readonly applied: number;
  readonly locked: boolean;
}

interface DamageIdentity {
  readonly sourceTeam?: Team;
  /** Actual damage element captured at settlement, independent of the actor's element. */
  readonly element?: Element;
  readonly damageKind?: DamageKind;
  readonly attackPresentation?: AttackPresentation;
  readonly id: string;
  readonly actor: string;
  readonly target: string;
  readonly reads: readonly StatBreakdown[];
  /** Damage credited after an optional life-bar cap. Formula output remains in result. */
  readonly creditedDamage?: number;
  /** Damage stopped by HP shields at settlement, after any separate damage buffer. */
  readonly shieldAbsorbed?: number;
  readonly hpBefore: number;
  readonly hpAfter: number;
  readonly toughnessBefore: number;
  readonly toughnessAfter: number;
}

export interface DamageTrace extends DamageIdentity {
  readonly trueDamage?: boolean;
  readonly estimate?: DamageEstimate;
  readonly kind: 'regular';
  readonly attack: string;
  readonly hit: number;
  readonly result: DamageResult;
  readonly toughness: ToughnessTrace;
  readonly targetPendingDefeat?: boolean;
  readonly absorbedDamage?: number;
}

export interface BreakDamageTrace extends DamageIdentity {
  readonly kind: 'break';
  readonly origin: BreakOrigin;
  readonly modifier?: string;
  readonly result: BreakDamageResult;
}

export interface ElationDamageTrace extends Omit<DamageTrace, 'kind' | 'result'> {
  readonly kind: 'elation';
  readonly result: import('../damage/special.js').ElationDamageResult;
}

export interface SuperBreakDamageTrace extends DamageIdentity {
  readonly kind: 'super-break';
  readonly attack: string;
  readonly provider: string;
  readonly conversion: string;
  readonly scope: Conversion['scope'];
  readonly coefficient: Conversion['coefficient'];
  readonly records: readonly ToughnessRecord[];
  readonly result: import('../damage/special.js').SuperBreakDamageResult;
}

export type BattleDamageTrace = DamageTrace | ElationDamageTrace | BreakDamageTrace | SuperBreakDamageTrace;

export type BattleStatus = 'running' | 'waiting' | 'waveCleared' | 'victory' | 'scenarioCompleted' | 'defeat' | 'blocked';

export interface BattleSnapshot extends Omit<BattleView, 'stat' | 'explain' | 'modifiers'> {
  readonly status: BattleStatus;
  readonly gameTimer?: { readonly limitAV: number; readonly remainingAV: number; readonly expired: boolean };
  readonly window?: InputWindow;
  readonly queue: readonly { readonly id: string; readonly entity: string; readonly remainingAV: number;
    readonly effectiveSpeed: number; readonly eligible: boolean }[];
  readonly actionOrder: ActionOrderProjection;
  readonly frames: readonly { readonly id: string; readonly label: string; readonly position: number;
    readonly context: ExecutionContext }[];
  readonly modifiers: readonly Omit<Modifier, 'resolved' | 'live' | 'listeners' | 'onRemove' | 'beforeLethalHit' | 'damageSettled'>[];
  readonly diagnostic?: string;
}

export type ActionKind = 'natural' | 'system' | InsertKind;

export interface ActionOrderProjection {
  readonly cycleRemainingAV: number;
  readonly naturalTurn?: { readonly id: string; readonly actor: string; readonly suspended: boolean;
    readonly subsequent: readonly { readonly action: string; readonly request: string; readonly label: string }[] };
  readonly current?: { readonly context: ExecutionContext; readonly label: string; readonly phase: string };
  readonly suspended: readonly ExecutionContext[];
  readonly pending: readonly (PendingRequest & { readonly runnable: boolean; readonly waiting?: string })[];
  readonly natural: readonly NaturalActionGroup[];
}

export interface ActionHistoryRow {
  readonly id: string;
  readonly number: number;
  readonly kind: ActionKind;
  readonly av: number;
  readonly deltaAV: number;
  readonly label: string;
  readonly context: ExecutionContext;
  readonly firstTrace: number;
  readonly trace: readonly number[];
  readonly randomCount: number;
  readonly continuations: readonly { readonly trace: number; readonly kind: 'actionSuspended' | 'actionResumed';
    readonly position: number; readonly child?: string }[];
  readonly damage: number;
  readonly targets: readonly { readonly entity: string; readonly damage: number }[];
  readonly resourceChanges: readonly { readonly trace: number; readonly fact: Fact }[];
  readonly checkpoint?: string;
}

export interface BattleCheckpoint {
  readonly id: string;
  readonly boundary: 'opening' | 'action' | 'turnEnd' | 'cycle' | 'terminal' | 'input' | 'wave' | 'phase';
  readonly action: string;
  readonly trace: number;
  readonly snapshot: BattleSnapshot;
}
