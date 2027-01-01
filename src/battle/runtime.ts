import { UnsupportedEquipmentError } from './equipment-error.js';
import { awaitingPhase, depletedPhase } from './phase.js';
import { contestsEncounter, isActive, isLiving, matchesAliveMask } from './lifecycle.js';
import { skillEligible, skillTargets, validateSkills } from './eligibility.js';
import { defeatEnergy } from './energy.js';
import type { ClosingReduction, ToughnessRecord, ToughnessTrace, Conversion } from './types.js';
import type { ConversionBatch } from './break.js';
import { applyToughness, eligibleGroups, isBroken, planToughness } from './toughness.js';
import { replayVersion } from './replay-identity.js';
import { projectActionHistory } from './presentation.js';
import { breakProbability, breakStatus, breakStatusName, captureBreak, resolveBreak, resolveConversion } from './break.js';
import type { BreakOrigin } from './break.js';
import { criticalChance, damageAdjustments, resolveHit } from './hit.js';
import { isFormationTarget } from './formation.js';
import { inspectAttributes, projectEntityInspection } from './inspection.js';
import type { BattleCheckpointSummary, EntityInspection } from './inspection.js';
import type { NodeInterruption, NodeResult } from './node-objective.js';
import { activeRequest, alive, applyEffect, BattleState, bounded, canRecoverPhase, enqueueRequest, enterPhase, entityAt, putEntity,
  consumeModifierTurn, finishRecovery, settleDefeat, updateRequest } from './state.js';
import type { Publish, RequestRecord, State } from './state.js';
import type {
  CompoundAction, CompoundProgress, ActionOrderProjection, Attack, BattleCheckpoint, BattleDamageTrace, BattleDefinition, BattleSnapshot, BattleStatus, BattleView, BreakDamageTrace, Effect, EntityProfile, ExecutionContext, Fact, InputWindow,
  Listener, Mode, Modifier, Option, RequestPriority, Skill, SkillCopy, SkillUse, Step, Team, TraceEntry, UltimateOption,
} from './types.js';

function validateOptions(label: string, options: readonly Option[]) {
  if (!options.length || options.some(o => typeof o.id !== 'string' || !o.id.trim()) ||
      new Set(options.map(o => o.id)).size !== options.length) {
    throw new Error(`没有有效且唯一的输入选项：${label}`);
  }
}

function declareSkillTargets(declare: NonNullable<Skill['abilityTargets']>, actor: string, selected?: string): Step {
  return { kind: 'compute', run: view => [{ kind: 'skillTargeting', actor,
    selection: { ...declare(view, actor, selected), timing: 'beforeUse' } }] };
}

interface Intent { readonly actor: string; readonly skill: Skill; readonly target?: string }
type Instruction = Step
  | { readonly kind: 'jointParticipant'; readonly attack: Attack }
  | { readonly kind: 'closeJointAttacks' }
  | { readonly kind: 'member'; readonly actor: string; readonly skill: string }
  | { readonly kind: 'settleCompound' }
  | { readonly kind: 'selectSkill'; readonly actor: string; readonly natural?: boolean }
  | { readonly kind: 'settleTurnStart'; readonly actor: string }
  | { readonly kind: 'tickBreakStatus'; readonly modifier: string }
  | { readonly kind: 'expireTurnStart'; readonly actor: string; readonly modifiers: readonly string[] }
  | { readonly kind: 'recoverToughness'; readonly actor: string }
  | { readonly kind: 'finishBreakHit'; readonly origin: BreakOrigin; readonly category: Attack['category']; readonly damage: string }
  | { readonly kind: 'prepareSkill'; readonly actor: string; readonly skill: Skill }
  | { readonly kind: 'beginRequest'; readonly id: string }
  | { readonly kind: 'restorePhase'; readonly request: string }
  | { readonly kind: 'startSkill' | 'finishSkill'; readonly intent: Intent };

type Insertion = { readonly kind: 'turnStart' | 'attackEnd' | 'actionEnd' | 'waveEnd' | 'resumeInput' | 'exclusiveEnd' | 'idle';
  readonly attack?: string };

interface AbilityFrame {
  readonly kind: 'ability';
  readonly id: string;
  readonly label: string;
  context: ExecutionContext;
  readonly steps: readonly Instruction[];
  position: number;
  insertion?: Insertion;
  resume?: Instruction;
  exclusive?: boolean;
  holdUltimateReservation?: true;
  requestRoot?: string;
  actionRoot?: 'natural' | 'inserted' | 'member';
  compound?: { definition: CompoundAction; completed: string[]; damage: number; hpLoss: number };
  started?: boolean;
  ultimatePrepared?: boolean;
  deferredAttack?: AttackFrame;
  joint?: JointAttack;
  skillImplants?: { actor: string; targets: Set<string> };
  activeSkillUse?: SkillUse;
}

interface AttackFrame {
  readonly kind: 'attack';
  readonly id: string;
  readonly label: string;
  readonly context: ExecutionContext;
  readonly attack: Attack;
  readonly targets: Set<string>;
  readonly entanglements: readonly string[];
  readonly hitOffset?: number;
  readonly pendingDefeats?: Map<string, string>;
  readonly joint?: JointAttack;
  readonly transfers?: ReadonlyMap<string, NonNullable<Modifier['lethalDamageTransfer']>>;
  readonly transferDefeats?: Map<string, string>;
  position: number;
  targetIndex: number;
  selectedTarget?: string;
  previousRandomTarget?: string;
  preparedTarget?: string;
  readonly records: ToughnessRecord[];
  readonly implantedTargets: Set<string>;
  pendingRecord?: ToughnessRecord;
  closing?: ClosingReduction[];
  closingCount?: number;
  converted?: boolean;
  batches?: ConversionBatch[];
  conversionSample?: { provider: string; id: string; multiplier: number };
  finishing?: boolean;
}

interface JointAttack {
  readonly defeats: Map<string, string>;
  readonly attacks: AttackFrame[];
  closing: boolean;
}

type Frame = AbilityFrame | AttackFrame;
type Selection = (id: string) => void;
interface InputPolicy {
  readonly origin: InputWindow['origin'];
  readonly ultimate: InputWindow['ultimate'];
  readonly resume?: Instruction;
  readonly aiOptions?: readonly string[];
}

interface PendingInput {
  readonly window: InputWindow;
  readonly select: Selection;
  readonly resume?: Instruction;
}

interface ReplayPosition {
  readonly tick: number;
  readonly revision: number;
  readonly trace: number;
  readonly context: ExecutionContext;
  readonly window?: { readonly id: string; readonly kind: InputWindow['kind']; readonly options: readonly string[] };
  readonly ultimates: readonly { readonly actor: string; readonly skill: string }[];
}

export type ReplayInput = ReplayPosition & (
  | { readonly kind: 'choice' | 'continue'; readonly selected: string }
  | { readonly kind: 'ultimate'; readonly actor: string; readonly skill: string }
);

function sameReplayValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const left = Object.entries(a);
  const right = b as Record<string, unknown>;
  return left.length === Object.keys(right).length &&
    left.every(([key, value]) => Object.hasOwn(right, key) && sameReplayValue(value, right[key]));
}

export interface BattleOptions {
  readonly mode?: Mode;
  readonly seed?: number;
  readonly budget?: number;
  /** Keep the Trace markers but skip retaining read-only inspection views. */
  readonly checkpoints?: boolean;
}

export interface BattleReplay {
  readonly schema: 3;
  readonly scenarioKey: string | null;
  readonly opening: import('./opening.js').OpeningConfiguration | null;
  readonly enemySteering: boolean;
  readonly scenario: string;
  readonly version: string;
  readonly mode: Mode;
  readonly seed: number;
  readonly budget: number;
  readonly end: number;
  readonly endTrace: number;
  readonly endStatus: BattleStatus;
  readonly endPosition: ReplayPosition;
  readonly inputs: readonly ReplayInput[];
}

export interface ReplayExecutionOptions {
  readonly onProgress?: (tick: number, end: number) => void;
  readonly onTrace?: (entries: readonly TraceEntry[]) => void;
  readonly signal?: AbortSignal;
  readonly cancelled?: () => boolean;
  readonly checkpoints?: boolean;
}

interface HistoricalState { readonly checkpoint: BattleCheckpoint; readonly view: BattleView }

interface Subscription {
  readonly listener: Listener;
  readonly active: () => boolean;
}

interface Dispatch {
  readonly fact: Fact;
  readonly candidates: readonly Subscription[];
  position: number;
}

const priorities: Readonly<Record<RequestPriority, number>> = { phaseChange: 0, reaction: 1, chain: 2, standard: 3, afterUltimate: 4 };
const breakElements = { physical: '物理', fire: '火', ice: '冰', thunder: '雷', wind: '风', quantum: '量子', imaginary: '虚数' } as const;
const binary: readonly Option[] = [{ id: 'yes', label: '发生' }, { id: 'no', label: '未发生' }];

// Battle definitions and steps are plain records/arrays plus executable callbacks.
// Copy their data on entry. Closures remain rules and must not hold mutable battle state.
function ownBattleData<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(ownBattleData) as T;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, ownBattleData(item)])) as T;
}

export class BattleRuntime {
  private readonly store: BattleState;
  private readonly profiles = new Map<string, EntityProfile>();
  private readonly listeners = new Map<string, readonly Listener[]>();
  private readonly events: Fact[] = [];
  private lastRulePath?: string;
  private readonly attackClaims = new Map<string, Set<string>>();
  private readonly frames: Frame[] = [];
  private readonly trace: TraceEntry[] = [];
  private readonly inputs: ReplayInput[] = [];
  private readonly checkpoints = new Map<string, HistoricalState>();
  private readonly checkpointsByAction = new Map<string, string>();
  private readonly suspendedActions = new Set<string>();
  private checkpointDue: { boundary: BattleCheckpoint['boundary']; action: string } | undefined;
  private readonly mode: Mode;
  private readonly seed: number;
  private readonly budget: number;
  private readonly captureCheckpoints: boolean;
  private cachedReplayVersion?: string;
  private randomState: number;
  private dispatch: Dispatch | undefined;
  private pending: PendingInput | undefined;
  private natural: ExecutionContext | undefined;
  private completedBoundary: ExecutionContext | undefined;
  private clearingWave = 0;
  private blockedTurn = false;
  private frozenTurn = false;
  private skippedNatural = false;
  private id = 0;
  private turnId = 0;
  private tick = 0;
  private searchBoundary = true;
  private status: BattleStatus = 'running';
  private diagnostic: string | undefined;
  private supportDiagnostic?: UnsupportedEquipmentError['diagnostic'];
  private nodeEnd?: 'execution-budget' | 'action-budget' | 'game-time-limit';

  private readonly definition: BattleDefinition;
  private readonly defeatListener: Listener;
  private readonly partyMembers: readonly string[];

  constructor(input: BattleDefinition, options: BattleOptions = {}) {
    const definition = ownBattleData(input);
    this.definition = definition;
    this.partyMembers = definition.entities.filter(entity => entity.team === 'ally' && !entity.battleEvent && !entity.summoner)
      .map(entity => entity.id);
    this.defeatListener = defeatEnergy(definition.defeatBaseEnergy);
    this.mode = options.mode ?? 'seeded';
    this.seed = options.seed ?? 1;
    this.budget = options.budget ?? 100_000;
    this.captureCheckpoints = options.checkpoints !== false;
    if (!Number.isSafeInteger(this.seed) || this.seed < 0 || this.seed > 0xffffffff ||
      !Number.isSafeInteger(this.budget) || this.budget < 1 ||
      (this.mode !== 'seeded' && this.mode !== 'observed')) throw new Error('Invalid battle execution options');
    const { nodeObjective, nodeActionBudget } = definition;
    if (nodeObjective?.kind === 'complete-waves' && nodeObjective.waves !== 1 + (definition.nextWaves?.length ?? 0))
      throw new Error('单节点目标与已组装波次数不一致');
    const validAV = (av: number) => Number.isFinite(av) && av >= 0;
    if (nodeActionBudget !== undefined && !validAV(nodeActionBudget) ||
        nodeObjective?.kind === 'complete-waves' && nodeObjective.timeLimit.kind === 'action-value' &&
        !validAV(nodeObjective.timeLimit.max)) throw new Error('单节点行动值上限无效');
    this.randomState = this.seed;
    for (const profile of definition.profiles) {
      if (this.profiles.has(profile.id)) throw new Error(`Duplicate profile ${profile.id}`);
      validateSkills(profile);
      this.profiles.set(profile.id, profile);
    }
    for (const entity of definition.entities) this.profile(entity.profile);
    for (const wave of definition.nextWaves ?? []) {
      if (wave.entities.length === 0 || wave.entities.some(entity => entity.team !== 'enemy')) {
        throw new Error('后续波次需要至少一名敌方实体');
      }
      for (const entity of wave.entities) this.profile(entity.profile);
    }
    this.store = new BattleState(definition);
    this.push('进战', definition.opening, { action: 'system:opening', actionKind: 'system' });
    this.commit('battle', (draft, publish) => {
      publish({ kind: 'battleStarted' });
      for (const { definition: entity } of draft.entities.values()) publish({ kind: 'entitySpawned', target: entity.id });
    });
  }

  snapshot(): BattleSnapshot {
    return structuredClone(this.readSnapshot());
  }

  searchPosition() {
    const { wave, cycle } = this.store.current();
    return { tick: this.tick, trace: this.trace.length, status: this.status, wave, cycle, boundary: this.searchBoundary };
  }

  searchContext(): ExecutionContext {
    return { ...(this.pending?.window.context ?? this.completedBoundary ?? this.execution()) };
  }

  searchWindow() {
    const window = this.pending?.window;
    if (!window) return undefined;
    const actor = window.actor ?? window.context.actor;
    const entity = actor === undefined ? undefined : this.store.current().entities.get(actor)?.definition;
    return { window: structuredClone(window), actor: entity && { team: entity.team, battleEvent: entity.battleEvent === true } };
  }

  searchProgress() {
    const { timeline, entities, points, fieldResources } = this.store.current();
    return { ...this.searchPosition(), av: timeline.av, cycleRemainingAV: timeline.cycleRemainingAV, points,
      fieldResources: Object.fromEntries(fieldResources), units: [...entities.values()].map(unit => ({
        id: unit.definition.id, profile: unit.definition.profile, team: unit.definition.team,
        hpOwner: unit.definition.hpOwner, summoner: unit.definition.summoner,
        slot: unit.definition.slot, enemyOccurrence: unit.definition.enemyOccurrence,
        summonGeneration: unit.definition.summonGeneration,
        battleEvent: unit.definition.battleEvent, hp: unit.hp, maxHp: unit.maxHp, phase: unit.phase, lifecycle: unit.lifecycle,
        ...(unit.actionAssociation === undefined ? {} : { actionAssociation: unit.actionAssociation }),
        ...(unit.temporaryDepartures ? { temporaryDepartures: [...unit.temporaryDepartures], ag: unit.ag } : {}),
        energy: unit.energy, counters: { ...unit.counters },
      })) };
  }

  searchSupported(): boolean {
    return this.mode === 'seeded' && !this.definition.enemySteering && this.definition.stopAfterWave === undefined &&
      this.definition.stopAfterPhase === undefined && this.definition.nodeObjective?.kind === 'complete-waves';
  }

  nodeResult(interruption?: NodeInterruption): NodeResult {
    const { wave, cycle, timeline } = this.store.current();
    const settled = this.status === 'victory' || this.status === 'waveCleared' ||
      (this.status === 'scenarioCompleted' && this.definition.stopAfterWave === wave);
    const progress = { wavesCleared: settled ? wave : wave - 1, cycle, actionValue: timeline.av };
    if (this.status === 'scenarioCompleted') return { ...progress, status: 'stopped', reason: 'research' };
    if (this.nodeEnd === 'execution-budget' || this.nodeEnd === 'action-budget')
      return { ...progress, status: 'stopped', reason: this.nodeEnd };
    if (this.status === 'blocked') return { ...progress, status: 'unsupported', reason: this.diagnostic ?? '战斗未能结算',
      ...(this.supportDiagnostic ? { diagnostic: { ...this.supportDiagnostic } } : {}) };
    if (interruption && (this.status === 'running' || this.status === 'waiting'))
      return { ...progress, status: 'stopped', reason: interruption };
    const objective = this.definition.nodeObjective ?? this.definition.reportedNodeObjective;
    if (objective && this.status === 'defeat')
      return { ...progress, status: 'lost', reason: this.nodeEnd === 'game-time-limit' ? this.nodeEnd : 'defeat' };
    if (!objective || objective.kind === 'unsupported')
      return { ...progress, status: 'unsupported', reason: objective?.reason ?? '关卡缺少正式节点目标' };
    if (settled && progress.wavesCleared === objective.waves) return { ...progress, status: 'won' };
    return { ...progress, status: 'pending' };
  }

  private readSnapshot(view = this.store.view()): BattleSnapshot {
    const { revision, av, cycle, wave, phase, fieldResources, entities, modifiers, points, pointLimit, enemyCapacity, active, requests } = view;
    const actionOrder = this.actionOrder();
    const objective = this.definition.nodeObjective;
    const timeLimit = objective?.kind === 'complete-waves' && objective.timeLimit.kind === 'action-value'
      ? objective.timeLimit.max : undefined;
    return {
      revision, av, cycle, entities, points, pointLimit, requests, ...(active === undefined ? {} : { active }),
      ...(wave === undefined ? {} : { wave }), ...(phase === undefined ? {} : { phase }),
      ...(fieldResources === undefined ? {} : { fieldResources }),
      ...(enemyCapacity === undefined ? {} : { enemyCapacity }),
      status: this.status, actionOrder,
      ...(timeLimit === undefined ? {} : { gameTimer: {
        limitAV: timeLimit, remainingAV: Math.max(0, timeLimit - av),
        expired: this.nodeEnd === 'game-time-limit',
      } }),
      queue: actionOrder.natural.flatMap(({ remainingAV, actions }) => actions.map((action) => ({ ...action, remainingAV }))),
      frames: this.frames.map(({ id, label, position, context }) => ({ id, label, position, context })),
      modifiers: modifiers.map((modifier) => {
        const visible = { ...modifier };
        delete visible.resolved;
        delete visible.live;
        delete visible.listeners;
        delete visible.onRemove;
        delete visible.damageSettled;
        delete visible.beforeLethalHit;
        return visible;
      }),
      ...(this.pending ? { window: this.pending.window } : {}),
      ...(this.diagnostic ? { diagnostic: this.diagnostic } : {}),
      ...(this.supportDiagnostic ? { supportDiagnostic: { ...this.supportDiagnostic } } : {}),
    };
  }

  actionHistory() {
    return structuredClone(projectActionHistory(this.trace, this.checkpointsByAction));
  }

  checkpoint(id: string): BattleCheckpoint | undefined {
    return structuredClone(this.checkpoints.get(id)?.checkpoint);
  }

  inspectionCheckpoints(after = 0): readonly BattleCheckpointSummary[] {
    return [...this.checkpoints.values()].filter(({ checkpoint }) => checkpoint.trace > after).map(({ checkpoint }) => {
      const { id, action, boundary, trace, snapshot } = checkpoint;
      const window = boundary === 'input' ? snapshot.window : undefined;
      return { id, action, boundary, trace, av: snapshot.av, revision: snapshot.revision,
        ...(window ? { window: { id: window.id, label: window.label, origin: window.origin } } : {}) };
    });
  }

  inspectionCheckpointsSince(index: number): readonly BattleCheckpointSummary[] {
    return [...this.checkpoints.values()].slice(index).map(({ checkpoint }) => {
      const { id, action, boundary, trace, snapshot } = checkpoint;
      const window = boundary === 'input' ? snapshot.window : undefined;
      return { id, action, boundary, trace, av: snapshot.av, revision: snapshot.revision,
        ...(window ? { window: { id: window.id, label: window.label, origin: window.origin } } : {}) };
    });
  }

  inspect(entity: string, checkpoint?: string) {
    const { view, subject } = this.inspectionView(entity, checkpoint);
    return structuredClone(inspectAttributes(view, subject));
  }

  inspectEntity(entity: string, checkpoint?: string): EntityInspection {
    const { view, subject } = this.inspectionView(entity, checkpoint);
    return structuredClone(projectEntityInspection(view, subject, this.profiles));
  }

  private inspectionView(entity: string, checkpoint?: string) {
    const view = checkpoint === undefined ? this.store.view() : this.checkpoints.get(checkpoint)?.view;
    const subject = view?.entities.find(({ definition }) => definition.id === entity);
    if (!view || !subject) throw new Error('检查点或实体不存在');
    return { view, subject };
  }

  private saveCheckpoint(boundary: BattleCheckpoint['boundary'], action: string, context?: ExecutionContext): void {
    const id = 'checkpoint:' + action;
    const trace = this.record('checkpoint', boundary, id, undefined, context).sequence;
    if (!this.captureCheckpoints) return;
    const view = this.store.view();
    const checkpoint = { id, boundary, action, trace, snapshot: this.readSnapshot(view) };
    this.checkpoints.set(id, { checkpoint, view });
    this.checkpointsByAction.set(action, id);
  }

  history(from = 0): readonly TraceEntry[] {
    return structuredClone(from ? this.trace.slice(from) : this.trace);
  }

  ultimateOptions(): readonly UltimateOption[] {
    if (this.status !== 'running' && this.status !== 'waiting') return [];
    if (this.pending?.window.ultimate === 'unavailable' || !this.livingEnemy() ||
        this.frames.some(frame => frame.kind === 'ability' && frame.holdUltimateReservation) ||
        this.store.view().entities.some(depletedPhase)) return [];
    const reserved = new Set(this.store.view().requests.filter(({ kind }) => kind === 'ultimate').map(({ actor }) => actor));
    return this.store.view().entities.flatMap((entity) => {
      const { id: actor, team, profile } = entity.definition;
      if (team !== 'ally' || this.inactive(actor) || reserved.has(actor)) return [];
      return this.profile(profile).skills.filter((skill) => skill.category === 'ultimate' && !skill.insertOnly && this.legal(actor, skill))
        .map(({ id: skill, name }) => ({ actor, skill, label: `${entity.definition.name} · ${name}` }));
    });
  }

  queueUltimate(actor: string, skill: string, window?: string): void {
    if (window !== this.pending?.window.id) throw new Error('输入窗口已过期，或缺少当前窗口身份');
    const option = this.ultimateOptions().find((entry) => entry.actor === actor && entry.skill === skill);
    if (!option) throw new Error('当前不能排入该终结技');
    const pending = this.pending;
    const frame = this.frames.at(-1);
    if (pending?.resume && (frame?.kind !== 'ability' || frame.id !== pending.window.context.frame)) {
      throw new Error('输入窗口缺少继续位置');
    }
    const position = this.position();
    this.apply(pending?.window.id ?? 'ultimateIntent', [{ kind: 'enqueue', request: { kind: 'ultimate', actor, skill, label: option.label } }], position.context);
    this.inputs.push({ ...position, kind: 'ultimate', actor, skill });
    this.searchBoundary = true;
    this.record('ultimateIntent', option.label, window ?? 'ultimateIntent', { actor, skill }, position.context);
    if (pending?.window.kind === 'postAction') {
      this.pending = { ...pending, window: { ...pending.window, ultimates: this.ultimateOptions() } };
    }
    if (pending?.resume && frame?.kind === 'ability') {
      frame.resume = pending.resume;
      frame.insertion = { kind: 'resumeInput' };
      this.pending = undefined;
      this.status = 'running';
      this.record('windowSuspended', pending.window.label, pending.window.id, pending.window.context, pending.window.context);
    }
  }

  submit(window: string, selected: string): void {
    const pending = this.pending;
    if (!pending || pending.window.id !== window || !pending.window.options.some(({ id }) => id === selected)) {
      throw new Error('输入窗口已过期，或选项当前不合法');
    }
    const position = this.position();
    this.pending = undefined;
    this.status = 'running';
    const kind = pending.window.kind === 'postAction' ? 'continue' : 'choice';
    this.inputs.push({ ...position, kind, selected });
    this.searchBoundary = true;
    this.record(kind, pending.window.label, window, { selected }, position.context);
    try {
      pending.select(selected);
    } catch (error) {
      this.stop(error);
    }
  }

  step(): BattleSnapshot {
    this.advanceOne();
    return this.snapshot();
  }

  /** Run the same tick as step(). Report boundaries where ultimate opportunities may have changed. */
  stepForSearch(): void {
    const before = this.store.current();
    const action = this.frames.at(-1)?.context.action;
    const boundary = this.completedBoundary;
    this.advanceOne();
    this.searchBoundary = before !== this.store.current() || action !== this.frames.at(-1)?.context.action ||
      boundary !== this.completedBoundary;
  }

  advance(): BattleSnapshot {
    while (this.status === 'running') this.advanceOne();
    return this.snapshot();
  }

  exportReplay(): BattleReplay {
    return structuredClone({
      schema: 3, scenarioKey: this.definition.scenarioKey ?? null, opening: this.definition.configuration ?? null,
      enemySteering: this.definition.enemySteering ?? false, scenario: this.definition.id,
      version: this.cachedReplayVersion ??= replayVersion(this.definition), mode: this.mode, seed: this.seed,
      budget: this.budget, end: this.tick, endTrace: this.trace.length, endStatus: this.status, endPosition: this.position(), inputs: this.inputs,
    });
  }

  static replay(definition: BattleDefinition, replay: BattleReplay, options: ReplayExecutionOptions = {}): BattleRuntime {
    const steps = BattleRuntime.replaySteps(definition, replay, options);
    let next = steps.next();
    while (!next.done) next = steps.next();
    return next.value;
  }

  static async replayAsync(definition: BattleDefinition, replay: BattleReplay, options: ReplayExecutionOptions = {}): Promise<BattleRuntime> {
    const steps = BattleRuntime.replaySteps(definition, replay, options);
    let next = steps.next();
    while (!next.done) {
      options.onProgress?.(next.value, replay.end);
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      next = steps.next();
    }
    options.onProgress?.(replay.end, replay.end);
    return next.value;
  }

  private static *replaySteps(definition: BattleDefinition, replay: BattleReplay, options: ReplayExecutionOptions): Generator<number, BattleRuntime> {
    if (replay.schema !== 3) throw new Error('不支持此回放版本，请重新生成 Schema 3 回放');
    if (typeof replay.mode !== 'string' || typeof replay.seed !== 'number' || typeof replay.budget !== 'number') {
      throw new Error('回放缺少有效执行参数 mode、seed 或 budget');
    }
    if (replay.scenarioKey !== (definition.scenarioKey ?? null) ||
      replay.enemySteering !== (definition.enemySteering ?? false) ||
      !sameReplayValue(replay.opening, definition.configuration ?? null) ||
      replay.scenario !== definition.id || replay.version !== replayVersion(definition) ||
      !Number.isSafeInteger(replay.end) || replay.end < 0 || replay.end > replay.budget + 1 || !Array.isArray(replay.inputs)) {
      throw new Error('回放场景、版本或执行范围不匹配');
    }
    const battle = new BattleRuntime(definition, { ...replay, checkpoints: options.checkpoints ?? true });
    battle.cachedReplayVersion = replay.version;
    let consumedTrace = 0;
    const flush = () => {
      if (options.signal?.aborted || options.cancelled?.()) throw new Error('回放重建已取消');
      if (options.onTrace) {
        const entries = battle.history(consumedTrace);
        consumedTrace += entries.length;
        options.onTrace(entries);
      }
    };
    let lastYield = Date.now();
    const reach = function* (tick: number) {
      if (!Number.isSafeInteger(tick) || tick < battle.tick || tick > replay.end) throw new Error('回放输入错位');
      while (battle.tick < tick && battle.status === 'running') {
        battle.stepForSearch();
        if (battle.tick % 128 === 0 || Date.now() - lastYield >= 12) { flush(); yield battle.tick; lastYield = Date.now(); }
      }
      flush();
      if (battle.tick !== tick) throw new Error(`回放缺少窗口 ${battle.pending?.window.id ?? '输入'} 的选择`);
    };
    for (const [inputIndex, input] of replay.inputs.entries()) {
      if (!input || typeof input !== 'object') throw new Error('回放含无效输入');
      const { kind, ...fields } = input;
      yield* reach(input.tick);
      if (kind === 'ultimate' && 'actor' in fields && 'skill' in fields) {
        const { actor, skill, ...position } = fields;
        if (!sameReplayValue(battle.position(), position)) throw new Error(`回放输入上下文不匹配 · inputs[${inputIndex}] · tick=${battle.tick} · expected=${JSON.stringify(position)} · actual=${JSON.stringify(battle.position())}`);
        battle.queueUltimate(actor, skill, position.window?.id);
      } else if ((kind === 'choice' || kind === 'continue') && 'selected' in fields) {
        const { selected, ...position } = fields;
        if (!position.window || (kind === 'continue') !== (position.window.kind === 'postAction') ||
            !sameReplayValue(battle.position(), position)) throw new Error(`回放输入上下文不匹配 · inputs[${inputIndex}] · tick=${battle.tick} · expected=${JSON.stringify(position)} · actual=${JSON.stringify(battle.position())}`);
        battle.submit(position.window.id, selected);
      } else throw new Error('回放含未知输入');
    }
    yield* reach(replay.end);
    if (battle.status !== replay.endStatus || battle.trace.length !== replay.endTrace || !sameReplayValue(battle.position(), replay.endPosition)) throw new Error('回放结束检查点不匹配');
    return battle;
  }

  private position(): ReplayPosition {
    const window = this.pending?.window;
    const context = { ...(window?.context ?? this.execution()) };
    delete context.rootAttack;
    return {
      tick: this.tick, revision: this.store.view().revision, trace: this.trace.length,
      context,
      ...(window ? { window: { id: window.id, kind: window.kind, options: window.options.map(({ id }) => id) } } : {}),
      ultimates: this.ultimateOptions().map(({ actor, skill }) => ({ actor, skill })),
    };
  }

  private livingEnemy(): boolean {
    return [...this.store.current().entities.values()].some(entity =>
      entity.definition.team === 'enemy' && isActive(entity));
  }

  private teamContestsEncounter(team: Team): boolean {
    return [...this.store.current().entities.values()].some(entity =>
      entity.definition.team === team && contestsEncounter(entity));
  }

  private partyContestsEncounter(): boolean {
    if (this.definition.nodeObjective?.kind !== 'complete-waves') return this.teamContestsEncounter('ally');
    const { entities } = this.store.current();
    return this.partyMembers.some(id => {
      const member = entities.get(id);
      return member !== undefined && contestsEncounter(member);
    });
  }

  private execution(): ExecutionContext {
    const frame = this.frames.at(-1);
    return frame ? { ...frame.context, frame: frame.id, position: frame.position,
      ...(frame.kind === 'attack' ? { attack: frame.id, rootAttack: this.frames.findLast(item =>
        item.kind === 'attack' && item.attack.damageKind !== 'additional' && item.attack.damageKind !== 'dot')?.id ?? frame.id,
        hit: (frame.hitOffset ?? 0) + frame.position + 1 } : {}) } :
      this.completedBoundary ?? this.natural ?? {};
  }

  private profile(id: string): EntityProfile {
    const profile = this.profiles.get(id);
    if (!profile) throw new Error(`缺少实体 Profile ${id}`);
    return profile;
  }

  private record(kind: string, label: string, cause: string, detail?: unknown, context = this.execution()): TraceEntry {
    const { av, revision } = this.store.view();
    const entry = { sequence: this.trace.length + 1, av, revision, cause, context, kind, label, ...(detail === undefined ? {} : { detail }) };
    this.trace.push(entry);
    return entry;
  }

  private compoundFrame(id?: string) {
    if (!id) return;
    return this.frames.findLast((frame): frame is AbilityFrame => frame.kind === 'ability' && frame.id === id)?.compound;
  }

  private progress(id?: string): CompoundProgress | undefined {
    const current = this.compoundFrame(id);
    if (id && current) return { id, completed: [...current.completed], damage: current.damage, hpLoss: current.hpLoss, currentDamage: () => current.damage };
    return undefined;
  }

  private recordDamage(label: string, cause: string, detail: BattleDamageTrace): void {
    const current = this.compoundFrame(this.execution().compound);
    if (current && !('trueDamage' in detail && detail.trueDamage)) {
      current.damage += detail.creditedDamage ?? detail.result.damage;
      current.hpLoss += Math.max(0, detail.hpBefore - detail.hpAfter);
    }
    this.record('damage', label, cause, detail);
  }

  private publish(facts: readonly Fact[], context = this.execution()): void {
    for (const input of facts) {
      const sourceTeam = input.sourceTeam ?? (input.actor ? this.store.current().entities.get(input.actor)?.definition.team : undefined);
      const fact = { ...input, ...(sourceTeam ? { sourceTeam } : {}), context: input.context && Object.keys(input.context).length ? input.context : context };
      const { modifier, ...fields } = fact;
      if (modifier?.implant && (fact.kind === 'modifierAdded' || fact.kind === 'modifierChanged')) {
        const scope = this.frames.findLast(frame => frame.kind === 'attack' || frame.skillImplants !== undefined);
        if (scope?.kind === 'attack' && scope.attack.actor === modifier.source) scope.implantedTargets.add(modifier.holder);
        if (scope?.kind === 'ability' && scope.skillImplants?.actor === modifier.source)
          scope.skillImplants.targets.add(modifier.holder);
      }
      this.record('event', fact.kind, fact.cause, { ...fields, ...(modifier ? { modifier: modifier.id } : {}) }, fact.context);
      if (fact.kind === 'requestCancelled') {
        const request = this.store.current().requests.find(({ id }) => id === fact.request);
        if (request) this.record('requestCancelled', request.label, request.id, { source: request.cause, reason: fact.reason }, fact.context);
      }
      this.events.push(fact);
    }
  }

  private commit(cause: string, operation: (draft: State, publish: Publish) => void, context = this.execution()): void {
    this.publish(this.store.commit(cause, operation, context), context);
  }

  private apply(cause: string, effects: readonly Effect[], context = this.execution()): void {
    if (effects.length === 0) return;
    for (const effect of effects) if (effect.kind === 'spawn') this.profile(effect.entity.profile);
    const joint = this.frames.findLast(frame => frame.kind === 'ability' && frame.joint)?.joint;
    const facts = this.store.effects(cause, effects, context, joint !== undefined);
    if (joint) this.collectDefeats(joint.defeats, facts);
    this.publish(facts, context);
    this.record('commit', effects.map(({ kind }) => kind).join(', '), cause, this.effectDetails(effects), context);
  }

  private collectDefeats(defeats: Map<string, string>, facts: readonly Fact[]): void {
    for (const fact of facts) {
      if (fact.kind === 'hpChanged' && fact.actor && fact.target && fact.hp && fact.hp.before > 0 &&
          fact.hp.after === 0 && fact.hp.kind !== 'synchronization') defeats.set(fact.target, fact.actor);
    }
  }

  private settleDefeats(defeats: Map<string, string>, cause: string, context: ExecutionContext): void {
    if (defeats.size) this.commit(cause, (draft, publish) => {
      for (const [target, source] of defeats) settleDefeat(draft, target, source, publish);
    }, context);
    defeats.clear();
  }

  private effectDetails(effects: readonly Effect[]): unknown {
    return effects.map((effect) => {
      if (effect.kind === 'enqueue') return {
        kind: effect.kind, actor: effect.request.actor, request: effect.request.kind, label: effect.request.label,
      };
      if (effect.kind === 'modifier') return { kind: effect.kind, id: effect.modifier.id, holder: effect.modifier.holder };
      if (effect.kind === 'spawn') return { kind: effect.kind, entity: effect.entity.id };
      return effect;
    });
  }

  private stop(error: unknown): void {
    this.status = 'blocked';
    if (error instanceof UnsupportedEquipmentError) this.supportDiagnostic = error.diagnostic;
    this.diagnostic = error instanceof Error ? error.message : String(error);
    this.record('blocked', this.diagnostic, this.dispatch?.fact.id ?? this.frames.at(-1)?.id ?? 'battle');
  }

  private push(label: string, steps: readonly Instruction[], context = this.frames.at(-1)?.context ?? {}): AbilityFrame {
    const parent = this.frames.at(-1);
    const frame: AbilityFrame = { kind: 'ability', id: `frame:${++this.id}`, label, steps: ownBattleData(steps), position: 0,
      context: { ...context, ...(parent ? { parentFrame: parent.id } : {}) } };
    this.frames.push(frame);
    return frame;
  }

  private open(kind: InputWindow['kind'], label: string, options: readonly Option[], select: Selection, policy: InputPolicy, actor?: string, boundContext?: ExecutionContext) {
    validateOptions(label, options);
    const frame = this.frames.at(-1);
    const resume = this.executionProtected() ? undefined : policy.resume;
    if (resume && frame?.kind === 'ability' && this.store.current().requests
      .some(({ kind, stage, phase }) => kind === 'ultimate' && stage === 'queued' && phase === 'open')) {
      frame.resume = resume;
      frame.insertion = { kind: 'resumeInput' };
      return;
    }
    const context = boundContext ?? this.execution();
    const ultimate = policy.ultimate === 'interrupt' && !resume ? 'queue' : policy.ultimate;
    const window = { id: `window:${++this.id}`, kind, label, options, context, origin: policy.origin, ultimate,
      ...(policy.aiOptions === undefined ? {} : { aiOptions: policy.aiOptions }),
      ...(kind === 'postAction' ? { ultimates: this.ultimateOptions() } : {}),
      ...(actor === undefined ? {} : { actor }) };
    this.pending = { window, select, ...(resume === undefined ? {} : { resume }) };
    this.status = 'waiting';
    const trace = this.record('window', label, window.id, window, context).sequence;
    if (!this.captureCheckpoints) return;
    const id = `checkpoint:${window.id}`;
    const view = this.store.view();
    const checkpoint = { id, boundary: 'input' as const, action: context.action ?? window.id, trace, snapshot: this.readSnapshot(view) };
    this.checkpoints.set(id, { checkpoint, view });
  }

  private random(label: string, options: readonly Option[], select: Selection, probability?: number): void {
    const id = `decision:${++this.id}`;
    if (options.length === 0) throw new Error(`没有合法随机结果：${label}`);
    // Seeded and singleton choices bypass open(), but still need unambiguous identities.
    if (this.mode === 'seeded' || options.length === 1) validateOptions(label, options);
    const weighted = options.some(option => option.weight !== undefined);
    const total = options.reduce((sum, o) => sum + (o.weight ?? 1), 0);
    if (!Number.isFinite(total) || options.some(o => (o.weight ?? 1) <= 0) || weighted && probability !== undefined)
      throw new Error('随机权重必须为有限正数，且不能与二元概率混用');
    const distribution = options.map(({ id, label, weight }) => ({ id, label,
      probability: options.length === 1 ? 1 : probability === undefined ? (weight ?? 1) / total : id === 'yes' ? probability : 1 - probability }));
    if (distribution.some(o => !(o.probability > 0 && o.probability <= 1))) throw new Error('无效随机概率');
    if (options.length === 1) {
      const selected = options[0]!.id;
      this.record('decision', label, id, { selected, options, probability, distribution });
      select(selected);
      return;
    }
    if (this.mode === 'observed') {
      this.open('decision', label, options, (selected) => {
        this.record('decision', label, id, { selected, options, probability, distribution });
        select(selected);
      }, { origin: 'observation', ultimate: 'queue' });
      return;
    }
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    const roll = this.randomState / 0x100000000;
    let cursor = roll * total;
    const selected = weighted ? (options.find(option => (cursor -= option.weight ?? 1) < 0) ?? options.at(-1)!).id :
      probability === undefined ? options[Math.floor(roll * options.length)]!.id : roll < probability ? 'yes' : 'no';
    this.record('decision', label, id, { selected, options, probability, distribution, roll });
    select(selected);
  }

  private chance(label: string, probability: number, select: (did: boolean) => void): void {
    const p = bounded(probability, 0, 1);
    const options = p === 0 ? binary.slice(1) : p === 1 ? binary.slice(0, 1) : binary;
    this.random(label, options, (id) => select(id === 'yes'), p);
  }

  private subscribers(fact: Fact): readonly Subscription[] {
    const view = this.store.view();
    const candidates: Subscription[] = [];
    for (const entity of view.entities) {
      const { definition } = entity;
      if (!matchesAliveMask(entity, 'aliveOrLimbo') && fact.target !== definition.id) continue;
      const profile = this.profile(definition.profile);
      const registered = this.listeners.get(definition.id) ?? [profile, ...(profile.behaviors ?? [])]
        .flatMap(behavior => behavior.listeners?.(definition.id) ?? []);
      this.listeners.set(definition.id, registered);
      for (const listener of registered) if (listener.kind === fact.kind) candidates.push({
        listener, active: () => {
          const state = this.store.current();
          if (fact.target === definition.id) {
            if (fact.kind === 'entityDied' || fact.kind === 'entityDeparted') return true;
            if (fact.kind === 'phaseDepleted') {
              const owner = entityAt(state, definition.id);
              return awaitingPhase(owner, owner);
            }
          }
          return matchesAliveMask(entityAt(state, definition.id), listener.ownerMask ?? 'alive');
        },
      });
    }
    for (const modifier of view.modifiers) {
      for (const listener of modifier.listeners ?? []) if (listener.kind === fact.kind) candidates.push({
        listener, active: () => this.store.current().modifiers.has(modifier.id) &&
          (listener.ownerMask === undefined ||
            matchesAliveMask(entityAt(this.store.current(), modifier.holder), listener.ownerMask)),
      });
    }
    if (fact.kind === 'modifierRemoved' && fact.modifier?.onRemove) candidates.push({
      listener: { kind: fact.kind, run: fact.modifier.onRemove }, active: () => true,
    });
    for (const listener of this.definition.fieldListeners ?? []) {
      if (listener.kind === fact.kind) candidates.push({ listener, active: () => true });
    }
    if (fact.kind === this.defeatListener.kind) candidates.push({ listener: this.defeatListener, active: () => true });
    return candidates.toSorted((a, b) => (b.listener.priority ?? 0) - (a.listener.priority ?? 0));
  }

  private notify(): boolean {
    if (!this.dispatch) {
      const fact = this.events.shift();
      if (!fact) {
        // Closing facts and their reactions can outlive the attack frame. Reclaim only
        // after dispatch drains, including nested callbacks and deferred segments.
        for (const id of this.attackClaims.keys()) {
          if (!this.frames.some(frame => frame.context.attack === id ||
            (frame.kind === 'attack' ? frame.id : frame.deferredAttack?.id) === id)) this.attackClaims.delete(id);
        }
        return false;
      }
      this.dispatch = { fact, candidates: this.subscribers(fact), position: 0 };
    }
    const { fact, candidates } = this.dispatch;
    const candidate = candidates[this.dispatch.position++];
    if (!candidate) {
      this.dispatch = undefined;
      if (fact.kind === 'phaseDepleted' && fact.target) this.queuePhaseRecovery(fact, fact.target);
    }
    else if (candidate.active()) {
      const { listener } = candidate;
      if (listener.originPath) this.lastRulePath = listener.originPath;
      const effects = listener.run(fact, this.store.view());
      const attack = fact.context?.attack;
      const claim = (once: Listener['oncePerAttack']) => {
        if (!attack || !once) return true;
        const claims = this.attackClaims.get(attack) ?? new Set<string>();
        const { source, effect, target } = once(fact);
        const key = JSON.stringify([source, effect, target]);
        if (claims.has(key)) return false;
        claims.add(key);
        this.attackClaims.set(attack, claims);
        return true;
      };
      if (effects.length && !claim(listener.oncePerAttack)) return true;
      this.apply(fact.id, ownBattleData(effects), fact.context);
      const steps = listener.steps?.(fact, this.store.view());
      if (steps?.length && claim(listener.onceStepsPerAttack)) this.push('事件结算', steps, fact.context);
    }
    return true;
  }

  private inactive(actor: string): boolean {
    const state = this.store.current();
    return !alive(state, actor) || [...state.modifiers.values()].some((m) => m.holder === actor && m.blocksAction);
  }

  private legal(actor: string, skill: Skill, execution?: Intent, request?: RequestRecord): boolean {
    return skillEligible(this.store.view(), entityAt(this.store.current(), actor), skill, execution,
      request?.phaseRecovery === undefined ? 'alive' : 'aliveOrLimbo');
  }

  private queuePhaseRecovery(fact: Fact, actor: string): void {
    const state = this.store.current();
    const entity = entityAt(state, actor);
    if (!awaitingPhase(entity, entity) || state.requests.some(entry => entry.actor === actor &&
        activeRequest(entry) && canRecoverPhase(entity, entry))) return;
    const ability = this.profile(entity.definition.profile).phaseRecovery;
    const phase = entity.phase ?? 1;
    const request = { kind: 'ability', actor, skill: ability?.id ?? 'phase-recovery',
      label: ability?.name ?? `第 ${phase + 1} 阶段入场`, phase: 'actionEnd', exclusive: true } as const;
    this.commit(fact.id, (draft, publish) => enqueueRequest(draft, request, fact.id, publish, fact.context, phase), fact.context);
  }

  private recoverPhase(entry: RequestRecord, context: ExecutionContext): void {
    const { actor } = entry;
    const state = this.store.current();
    const entity = entityAt(state, actor);
    if (entity.lifecycle === 'departed') return;
    if (!canRecoverPhase(entity, entry)) throw new Error(`阶段恢复已失去执行资格：${actor}`);
    let phase = 0;
    this.commit(entry.id, (draft, publish) => { phase = enterPhase(draft, actor, publish); }, context);
    this.record('phaseStarted', `第 ${phase} 阶段入场`, entry.id, { wave: state.wave, phase, entity: actor }, context);
  }

  private prepare(actor: string, skill: Skill, frame: AbilityFrame): void {
    const origin = skill.category === 'ultimate' ? 'ultimateTarget' : 'ordinaryTarget';
    const natural = frame.context.turn !== undefined && frame.context.request === undefined;
    const request = this.currentRequest(frame.context.request);
    if (!this.legal(actor, skill, undefined, request) || request && !this.requestEligible(request)) {
      if (natural) this.selection(actor, true);
      else if (request) this.cancelRequest(request, '技能已失去执行资格');
      else throw new Error(`技能已失去执行资格：${actor} / ${skill.id}`);
      return;
    }
    if (request?.kind === 'ultimate' && !frame.ultimatePrepared) {
      frame.ultimatePrepared = true;
      frame.resume = { kind: 'prepareSkill', actor, skill };
      this.commit(request.id, (_draft, publish) => publish({
        kind: 'ultimatePrepared', actor, skill: skill.id, category: 'ultimate', request: request.id,
      }));
      return;
    }
    const accept = (target?: string) => {
      const intent = { actor, skill, ...(target === undefined ? {} : { target }) };
      this.push(skill.name, [{ kind: 'startSkill', intent }]);
    };
    if (request?.phaseRecovery !== undefined) {
      accept(actor);
      return;
    }
    const targets = skillTargets(this.store.view(), actor, skill);
    if (!targets) {
      accept();
      return;
    }
    const policy = request?.request.targetPolicy;
    if (request && policy) {
      if (policy.original && targets.some(option => option.id === policy.original)) accept(policy.original);
      else if (policy.fallback === 'abort') this.cancelRequest(request, '原目标不再合法');
      else if (policy.fallback === 'random') this.random(skill.name, targets, accept);
      else accept(targets[0]!.id);
      return;
    }
    if (skill.targetSelection === 'random') {
      this.random(skill.name, targets, accept);
      return;
    }
    if (request?.stage === 'preparing') this.updateRequestStage(request, 'targeting');
    const interruptible = natural || request?.request.interruptBeforeStart;
    this.open('target', skill.name, targets, accept, interruptible
      ? { origin, ultimate: 'interrupt', resume: { kind: 'prepareSkill', actor, skill } }
      : { origin, ultimate: 'queue' }, actor);
  }

  private selection(actor: string, natural: boolean): void {
    const request = this.currentRequest(this.frames.at(-1)?.context.request);
    if (this.inactive(actor) || request && !this.requestEligible(request)) {
      if (request) this.cancelRequest(request, '行动者已失去执行资格');
      else if (natural) this.skipNatural('无法行动');
      return;
    }
    const entity = entityAt(this.store.current(), actor);
    if (!this.store.view().entities.some(opponent => isActive(opponent) && opponent.definition.team !== entity.definition.team)) {
      if (request) this.cancelRequest(request, '没有有效敌对目标');
      return;
    }
    const profile = this.profile(entity.definition.profile);
    const legal = profile.skills
      .filter((skill) => !skill.insertOnly && (skill.category === 'basic' || skill.category === 'skill') && this.legal(actor, skill));
    const isEnemy = entity.definition.team === 'enemy';
    const aiOptions = isEnemy ? legal.filter(skill => skill.enemyAi?.(this.store.view(), actor) ?? true) : legal;
    const steering = isEnemy && natural && this.definition.enemySteering === true && aiOptions.length !== legal.length;
    const available = steering ? legal : aiOptions;
    if (available.length === 0) {
      if (request) this.cancelRequest(request, '没有合法技能');
      return;
    }
    if (profile.autoSelectSkill && available.length === 1) {
      this.push('准备技能', [{ kind: 'prepareSkill', actor, skill: available[0]! }]);
      return;
    }
    const select = (id: string) => this.push('准备技能', [{ kind: 'prepareSkill', actor, skill: available.find((skill) => skill.id === id)! }]);
    this.open(isEnemy ? 'enemy' : 'skill', `${entity.definition.name} · 选择技能`,
      available.map(({ id, name }) => ({ id, label: name })), select, {
        origin: natural ? 'naturalSkill' : 'insertSkill',
        ...(steering ? { aiOptions: aiOptions.map(({ id }) => id) } : {}),
        ...(natural || request?.request.interruptBeforeStart
          ? { ultimate: 'interrupt', resume: { kind: 'selectSkill', actor, natural } }
          : { ultimate: 'queue' }),
      }, actor);
  }

  private executeSkillUse(use: SkillUse, context: ExecutionContext): readonly Step[] {
    const view = this.store.view();
    const hooks = view.entities.filter(isLiving).flatMap(({ definition }) => {
      const profile = this.profile(definition.profile);
      return [profile, ...(profile.behaviors ?? [])]
        .flatMap(behavior => (behavior.skillUse ?? []).map(hook => ({ hook, owner: definition.id, slot: definition.slot })));
    }).sort((left, right) => left.slot - right.slot || (left.hook.id < right.hook.id ? -1 : Number(left.hook.id > right.hook.id)));
    if (use.copyable && !use.copied) {
      const repeat = hooks.reduce<SkillCopy | undefined>(
        (selected, { hook, owner }) => selected ?? hook.copy?.(view, use, owner), undefined);
      if (repeat) {
        const original = (target?: string): Step => ({
          kind: 'skillUse', use: { ...use, copyable: false, ...(target === undefined ? {} : { target }) },
        });
        const resume: Step = { kind: 'compute', run: next => {
          if (use.target === undefined || next.entities.some(entry =>
            entry.definition.id === use.target && isFormationTarget(entry))) return [original()];
          const options = (current: BattleView) => current.entities.filter(entry =>
            entry.definition.team === 'enemy' && isFormationTarget(entry))
            .map(({ definition }) => ({ id: definition.id, label: definition.name }));
          return options(next).length === 0 ? [] : [{
            kind: 'choose', input: 'random', label: `${repeat.label}·原战技备用目标`,
            options, select: target => [original(target)],
          }];
        } };
        return [{ kind: 'call', label: repeat.label, exclusive: true, steps: [
          ...repeat.begin,
          { kind: 'skillUse', use: { ...use, copied: true } },
          resume, { kind: 'compute', run: repeat.finish },
        ] }];
      }
    }
    const result: Step[] = [];
    const targets = use.abilityTargets?.(view, use.actor, use.target);
    const resolvedUse = targets ? { ...use, resolvedTargets: targets } : use;
    if (!use.copied && use.pay) result.push(...use.pay(view, use.actor));
    if (targets) result.push({ kind: 'skillTargeting', actor: use.actor, selection: { ...targets, timing: 'beforeUse' } });
    for (const { hook, owner } of hooks) {
      if (hook.before) result.push({ kind: 'compute', run: next => hook.before!(next, resolvedUse, owner, context) });
    }
    result.push({ kind: 'compute', run: next => use.execute(next, resolvedUse) });
    const actor = entityAt(this.store.current(), use.actor).definition;
    if (actor.natural === false && this.profile(actor.profile).substituteTurnAfter === (use.gameplayType ?? use.category)) {
      result.push({ kind: 'substituteTurn', entity: use.actor });
    }
    for (const { hook, owner } of hooks) {
      if (hook.after) result.push({ kind: 'compute', run: next => hook.after!(next, resolvedUse, owner, context) });
    }
    return result;
  }

  private runInstruction(instruction: Instruction, frame: AbilityFrame): void {
    const cause = frame.id;
    switch (instruction.kind) {
      case 'selectSkill':
        if (instruction.natural && (this.blockedTurn || this.inactive(instruction.actor) ||
          this.store.view().modifiers.some(modifier => modifier.holder === instruction.actor && modifier.blocksNaturalAction))) {
          this.skipNatural('无法行动');
        } else this.selection(instruction.actor, instruction.natural ?? false);
        return;
      case 'settleTurnStart':
        this.settleTurnStart(instruction.actor);
        return;
      case 'tickBreakStatus':
        this.tickBreakStatus(instruction.modifier);
        return;
      case 'expireTurnStart':
        this.expireTurnStart(instruction.actor, instruction.modifiers, cause);
        return;
      case 'recoverToughness':
        this.recoverToughness(instruction.actor, cause);
        frame.insertion = { kind: 'turnStart' };
        return;
      case 'exitBreak':
        this.recoverToughness(instruction.target, cause, true);
        return;
      case 'breakDamage': {
        const { actor, target, element, ratio } = instruction;
        if (!Number.isFinite(ratio) || ratio < 0) throw new Error('无效附加击破伤害倍率');
        const state = this.store.current();
        if (ratio === 0 || !alive(state, actor) || !alive(state, target)) return;
        const origin = captureBreak(this.store.view(), { actor, target, element, attack: cause, hit: 1, cause },
          entityAt(state, actor), entityAt(state, target));
        const damage = this.applyBreakDamage({ ...origin, coefficient: ratio });
        if (damage) {
          const callbacks = this.modifierDamageCallbacks([damage]);
          if (callbacks.length) this.push('附加击破伤害结算后', callbacks);
        }
        return;
      }
      case 'selfBreak': {
        const { target, element } = instruction;
        const unit = entityAt(this.store.current(), target);
        if (unit.hp <= 0 || unit.toughness <= 0 || isBroken(unit)) return;
        this.apply(cause, [{ kind: 'depleteToughness', entity: target, source: target }]);
        this.apply(cause, this.behaviors((behavior, view, owner) =>
          behavior.beforeBreakDamage?.({ actor: target, target, element, kind: 'direct', layer: 'normal' }, view, owner) ?? []));
        // TriggerStanceCountDown has no allied attacker. Use the monster's level
        // without importing any party member's break stats, passives or kill credit.
        const origin: BreakOrigin = { actor: target, target, element, cause, attack: cause, hit: 1,
          layer: 'normal', attackerLevel: unit.definition.level, maxToughness: unit.definition.toughness!,
          breakEffect: 0 };
        const damage = this.applyBreakDamage(origin);
        if (damage) this.finishBreakHit(origin, 'extra', damage.id);
        return;
      }
      case 'finishBreakHit':
        this.finishBreakHit(instruction.origin, instruction.category, instruction.damage);
        return;
      case 'prepareSkill':
        this.prepare(instruction.actor, instruction.skill, frame);
        return;
      case 'beginRequest': {
        const request = this.currentRequest(instruction.id);
        if (!request) return;
        if (this.requestEligible(request)) this.beginRequest(request, cause);
        else this.cancelRequest(request, '请求已失去执行资格');
        return;
      }
      case 'startSkill': {
        const { actor, skill, target } = instruction.intent;
        const request = this.currentRequest(frame.context.request);
        if (!this.legal(actor, skill, instruction.intent, request) || request && !this.requestEligible(request)) {
          const policy = request?.request.targetPolicy;
          if (request && policy && policy.fallback !== 'abort' && this.requestEligible(request) &&
              this.legal(actor, skill, undefined, request)) {
            this.prepare(actor, skill, frame);
            return;
          }
          if (request) this.cancelRequest(request, '技能或目标不再合法');
          else throw new Error(`技能或目标不再合法：${skill.name}`);
          return;
        }
        const root = this.frames.findLast((entry): entry is AbilityFrame =>
          entry.kind === 'ability' && entry.actionRoot !== undefined && entry.context.action === frame.context.action);
        const context = { ...this.execution(), skill: skill.id };
        if (root) root.context = { ...root.context, skill: skill.id };
        frame.context = { ...frame.context, skill: skill.id };
        this.beginRequest(request, cause, instruction.intent, context);
        if (request?.phaseRecovery !== undefined) {
          this.push(skill.name, [{ kind: 'restorePhase', request: request.id }, { kind: 'finishSkill', intent: instruction.intent }]);
          return;
        }
        const subject = entityAt(this.store.current(), actor).definition;
        const execute: Step = subject.team === 'ally' && !skill.managesUses ? {
          kind: 'skillUse', use: {
            actor, skill: skill.id, category: skill.category, gameplayType: skill.gameplayType ?? skill.category,
            ...(target === undefined ? {} : { target }), ...(skill.pay ? { pay: skill.pay } : {}),
            ...(skill.abilityTargets ? { abilityTargets: skill.abilityTargets } : {}),
            ...(skill.copyable ? { copyable: true } : {}),
            execute: (view, use) => skill.plan(view, actor, use.target, this.progress(frame.context.compound)),
          },
        } : { kind: 'compute', run: view => skill.plan(view, actor, target) };
        const targeting = subject.team !== 'ally' && !skill.managesUses && skill.abilityTargets
          ? [declareSkillTargets(skill.abilityTargets, actor, target)] : [];
        const execution = this.push(skill.name, [...targeting, execute, { kind: 'finishSkill', intent: instruction.intent }]);
        if (skill.holdUltimateReservation) execution.holdUltimateReservation = true;
        return;
      }
      case 'restorePhase': {
        const entry = this.currentRequest(instruction.request);
        if (!entry || entry.stage !== 'executing') throw new Error('阶段恢复请求未执行');
        this.recoverPhase(entry, this.execution());
        return;
      }
      case 'finishSkill': {
        // If a chain clears the wave, close it before skill-end reactions can consume its marks.
        if (!this.store.view().entities.some(entity => entity.definition.team === 'enemy' &&
          (isLiving(entity) || depletedPhase(entity)))) {
          const root = this.frames.findLast((entry): entry is AbilityFrame =>
            entry.kind === 'ability' && entry.context.action === frame.context.action && !!entry.deferredAttack);
          if (root?.deferredAttack) {
            const attack = root.deferredAttack;
            delete root.deferredAttack;
            frame.resume = instruction;
            this.closeDeferredAttack(attack, this.execution(), frame);
            return;
          }
        }
        const { actor, skill, target } = instruction.intent;
        this.commit(cause, (_draft, publish) => publish({
          kind: 'skillEnded', actor, category: skill.category, skill: skill.id, ...(target === undefined ? {} : { target }),
        }));
        return;
      }
      case 'skillUse': {
        const { actor, skill, category, copied, automatic } = instruction.use;
        const context: ExecutionContext = { ...frame.context, skillUse: {
          id: `${frame.id}/skill-use/${frame.position}`, actor, skill, category,
          ...(copied ? { copied } : {}), ...(automatic ? { automatic } : {}),
        } };
        const declared = this.profile(entityAt(this.store.current(), actor).definition.profile).skills.find(entry => entry.id === skill);
        const abilityTargets = instruction.use.abilityTargets ?? declared?.abilityTargets;
        const use = abilityTargets ? { ...instruction.use, abilityTargets } : instruction.use;
        const ability = this.push('技能结算', this.executeSkillUse(use, context), context);
        if (use.holdUltimateReservation || declared?.holdUltimateReservation) ability.holdUltimateReservation = true;
        ability.skillImplants = { actor, targets: new Set() };
        ability.activeSkillUse = use;
        return;
      }
      case 'activateUltimates': {
        const view = this.store.view();
        const steps = view.entities.filter(isLiving).flatMap(({ definition }): readonly Step[] => {
          const { id, team, energyMax, profile } = definition;
          if (team !== 'ally' || id === instruction.source) return [];
          if (energyMax !== undefined) return [{ kind: 'energy', entity: id, amount: energyMax, source: instruction.source }];
          return this.profile(profile).activateUltimate?.(view, id, instruction.source) ?? [];
        });
        if (steps.length > 0) this.push('激活终结技', steps);
        return;
      }
      case 'compute': {
        if (instruction.originPath) this.lastRulePath = instruction.originPath;
        const steps = instruction.run(this.store.view());
        if (steps.length > 0) this.push('规则', steps);
        return;
      }
      case 'compound': {
        if (frame.context.compound || new Set(instruction.members.map(m => m.actor)).size !== instruction.members.length)
          throw new Error('重复或嵌套复合行动');
        const outer = this.push(instruction.label, [
          ...instruction.members.map(member => ({ ...member, kind: 'member' as const })),
          { kind: 'settleCompound' },
        ]);
        outer.context = { ...outer.context, compound: outer.id };
        outer.exclusive = true;
        outer.compound = { definition: instruction, completed: [], damage: 0, hpLoss: 0 };
        this.record('compoundStarted', instruction.label, outer.id, instruction.members);
        return;
      }
      case 'member': {
        const { actor } = instruction;
        if (!this.livingEnemy() || this.inactive(actor)) return;
        const skill = this.profile(entityAt(this.store.current(), actor).definition.profile).skills
          .find(s => s.id === instruction.skill && s.insertOnly);
        if (!skill) throw new Error('缺少自动参演技能');
        if (!this.legal(actor, skill)) return;
        const child = this.push(skill.name, [{ kind: 'prepareSkill', actor, skill }], {
          compound: frame.id, actor, action: frame.id + '/' + frame.position, actionKind: 'extraAction',
          ...(frame.context.turnActor ? { turnActor: frame.context.turnActor } : {}),
          ...(frame.context.action ? { parentAction: frame.context.action } : {}),
        });
        child.actionRoot = 'member';
        this.record('actionPlanned', skill.name, frame.id);
        return;
      }
      case 'settleCompound': {
        const summary = this.progress(frame.id)!;
        this.record('compoundSettling', frame.label, frame.id, { completed: summary.completed, damage: summary.damage, hpLoss: summary.hpLoss });
        this.push(frame.label, frame.compound!.definition.finish(this.store.view(), summary));
        return;
      }
      case 'call':
        if (instruction.exclusive) this.push(instruction.label, instruction.steps).exclusive = true;
        else this.push(instruction.label, instruction.steps);
        return;
      case 'batch':
        this.apply(cause, instruction.effects);
        return;
      case 'choose': {
        const view = this.store.view();
        const options = instruction.options(view);
        if (options.length === 0 && instruction.onEmpty) {
          this.push(instruction.label, instruction.onEmpty(view));
          return;
        }
        const select = (id: string) => this.push(instruction.label, instruction.select(id, this.store.view()));
        if (instruction.input === 'random') this.random(instruction.label, options, select);
        else if (instruction.stageChoice) this.open('target', instruction.label, options, select,
          { origin: 'stageChoice', ultimate: 'unavailable' }, frame.context.actor);
        else this.open('target', instruction.label, options, select, instruction.ultimateWindow === 'interrupt'
          ? { origin: 'chainTarget', ultimate: 'interrupt', resume: instruction }
          : { origin: 'ordinaryTarget', ultimate: 'queue' }, frame.context.actor);
        return;
      }
      case 'chance':
        this.chance(instruction.label, instruction.probability(this.store.view()), (did) => {
          const procedure = did ? instruction.success : instruction.failure;
          if (procedure) this.push(instruction.label, procedure(this.store.view()));
        });
        return;
      case 'jointAttack': {
        if (instruction.attacks.some(attack => attack.completion || attack.deferDefeat)) {
          throw new Error('连携参与者必须各自提供完整的攻击');
        }
        const joint = this.push(instruction.label, [
          ...instruction.attacks.map(attack => ({ kind: 'jointParticipant', attack }) as const),
          { kind: 'closeJointAttacks' },
        ]);
        joint.exclusive = true;
        joint.joint = { defeats: new Map(), attacks: [], closing: false };
        return;
      }
      case 'closeJointAttacks': {
        const joint = frame.joint!;
        joint.closing = true;
        const attack = joint.attacks.shift();
        if (attack) {
          frame.resume = instruction;
          this.frames.push(attack);
        } else this.settleDefeats(joint.defeats, cause, this.execution());
        return;
      }
      case 'jointParticipant':
      case 'attack': {
        const attack = this.classifyAttack(instruction.attack, frame.context);
        const joint = instruction.kind === 'jointParticipant' ? frame.joint : undefined;
        if (!alive(this.store.current(), attack.actor) && !attack.allowDefeatedSource) return;
        const root = attack.completion !== undefined ? this.frames.findLast((entry): entry is AbilityFrame =>
          entry.kind === 'ability' && entry.actionRoot !== undefined && entry.context.action === frame.context.action) : undefined;
        if (attack.completion !== undefined && !root) throw new Error('分段攻击缺少所属行动');
        const previous = root?.deferredAttack;
        if (previous && previous.attack.actor !== attack.actor) throw new Error('分段攻击的行动者不一致');
        const implantedTargets = previous?.implantedTargets ?? new Set(attack.entryImplants);
        if (!attack.damageKind || attack.damageKind === 'skill') {
          const scope = this.frames.findLast((item): item is AbilityFrame => item.kind === 'ability' &&
            item.skillImplants?.actor === attack.actor && item.context.action === frame.context.action);
          if (scope?.skillImplants) {
            for (const target of scope.skillImplants.targets) implantedTargets.add(target);
            scope.skillImplants.targets.clear();
          }
        }
        const state = this.store.current();
        const attached = attack.damageKind === 'additional' && this.frames.some(entry => entry.kind === 'attack');
        const transfers = previous?.transfers ?? (attached ? undefined : new Map([...state.modifiers.values()]
          .flatMap(({ holder, lethalDamageTransfer }) => lethalDamageTransfer && alive(state, lethalDamageTransfer.receiver)
            ? [[holder, lethalDamageTransfer] as const] : [])));
        const current: AttackFrame = {
          implantedTargets,
          kind: 'attack', id: previous?.id ?? `attack:${++this.id}`, label: attack.label, attack,
          records: previous?.records ?? [], position: 0, targetIndex: 0, targets: previous?.targets ?? new Set(), context: frame.context,
          entanglements: previous?.entanglements ?? this.store.view().modifiers
            .filter(({ breakEffect }) => breakEffect?.element === 'quantum').map(({ id }) => id),
          ...(previous ? { hitOffset: (previous.hitOffset ?? 0) + previous.attack.hits.length } : {}),
          ...(joint ? { joint, pendingDefeats: joint.defeats } : attack.deferDefeat || previous?.attack.deferDefeat === 'chain'
            ? { pendingDefeats: previous?.pendingDefeats ?? new Map() } : {}),
          ...(transfers?.size ? { transfers, transferDefeats: previous?.transferDefeats ?? new Map() } : {}),
        };
        if (root) {
          if (attack.completion === 'chainEnd') delete root.deferredAttack;
          else root.deferredAttack = current;
        }
        this.frames.push(current);
        return;
      }
      default:
        this.apply(cause, [instruction]);
    }
  }

  private classifyAttack(attack: Attack, context: ExecutionContext): Attack {
    if (attack.damageKind && attack.damageKind !== 'skill') return attack;
    const scope = context.skillUse;
    const use = scope?.actor === attack.actor ? this.frames.findLast((entry): entry is AbilityFrame =>
      entry.kind === 'ability' && entry.activeSkillUse !== undefined && entry.context.skillUse?.id === scope.id &&
      entry.context.action === context.action)?.activeSkillUse : undefined;
    const aliases = this.behaviors((behavior, view, owner) =>
      behavior.attackCategoryAliases?.(use ? { attack, use } : { attack }, view, owner) ?? []);
    if (!aliases.length && !attack.categoryAliases?.length) return attack;
    const categoryAliases = [...new Set([...(attack.categoryAliases ?? []), ...aliases])].filter(category =>
      category !== attack.category || category !== (attack.damageCategory ?? attack.category));
    return { ...attack, categoryAliases };
  }

  private hit(frame: AttackFrame): void {
    if (frame.pendingRecord) {
      const record = frame.pendingRecord;
      delete frame.pendingRecord;
      frame.batches = this.conversionBatches(frame, [record], 'hit');
    }
    const batch = frame.batches?.shift();
    if (batch) {
      this.convert(frame, batch);
      return;
    }
    const hit = frame.attack.hits[frame.position];
    if (!hit) {
      const context = this.execution();
      if (frame.joint && !frame.joint.closing) {
        frame.joint.attacks.push(frame);
        this.frames.pop();
        return;
      }
      if (!frame.finishing && frame.attack.completion !== 'action' && this.closeToughness(frame)) return;
      if (!frame.finishing && frame.attack.completion !== 'action' && this.attackCallbacks(frame, context)) return;
      const end = { ...context, hit: (frame.hitOffset ?? 0) + frame.attack.hits.length };
      if (frame.attack.completion !== 'action' || frame.attack.deferDefeat !== 'chain') {
        if (frame.pendingDefeats && !frame.joint) this.settleDefeats(frame.pendingDefeats, frame.id, end);
      }
      if (frame.transferDefeats && frame.attack.completion !== 'action') {
        if (frame.joint) {
          for (const [target, source] of frame.transferDefeats) frame.joint.defeats.set(target, source);
        } else this.settleDefeats(frame.transferDefeats, frame.id, end);
      }
      this.frames.pop();
      const parent = this.frames.at(-1);
      const ability = parent?.kind === 'ability' ? parent : undefined;
      if (frame.finishing) {
        if (ability) ability.insertion = { kind: 'attackEnd', attack: frame.id };
      } else if (frame.attack.completion !== 'action') this.finishAttack(frame, context, ability);
      return;
    }
    if (hit.randomTarget && frame.targetIndex === 0) {
      frame.targetIndex++;
      const batch = frame.attack.allowDepletedTarget
        ? this.frames.findLast((entry): entry is AttackFrame => entry.kind === 'attack' && !!entry.pendingDefeats)
        : undefined;
      const candidates = hit.randomTarget.options(this.store.view(), frame.previousRandomTarget).filter(option =>
        alive(this.store.current(), option.id) || batch?.pendingDefeats?.has(option.id));
      if (candidates.length > 0) {
        this.random(hit.randomTarget.label, candidates, (id) => { frame.selectedTarget = id; frame.previousRandomTarget = id; });
        return;
      }
    }
    const prepared = frame.preparedTarget;
    delete frame.preparedTarget;
    const target = prepared ?? (hit.randomTarget ? frame.selectedTarget : hit.targets[frame.targetIndex++]);
    delete frame.selectedTarget;
    if (target === undefined) {
      frame.position++;
      frame.targetIndex = 0;
      return;
    }
    const defender = this.store.current().entities.get(target);
    const batching = this.frames.findLast((entry): entry is AttackFrame => entry.kind === 'attack' && !!entry.pendingDefeats);
    const defeats = batching?.pendingDefeats ??
      this.frames.findLast(entry => entry.kind === 'ability' && entry.joint)?.joint?.defeats;
    const pendingDefeat = defeats?.has(target) === true;
    if (!defender || defender.temporaryDepartures !== undefined || defender.lifecycle === 'departed' ||
        (!isLiving(defender) && !frame.attack.allowDepletedTarget && !(batching === frame && pendingDefeat))) return;
    const protection = this.frames.findLast(entry => entry.kind === 'attack' && entry.transfers !== undefined);
    const protecting = protection?.kind === 'attack' ? protection : undefined;
    const transfer = protecting?.transfers?.get(target);
    const receiver = protecting?.transfers && [...protecting.transfers.values()].some(rule => rule.receiver === target);
    const settlement = pendingDefeat ? 'pendingDefeat' : defeats || receiver ? 'deferred' : 'immediate';
    const number = (frame.hitOffset ?? 0) + frame.position + 1;
    if (!prepared) {
      const before = this.behaviors((behavior, view, owner) => {
        if (!behavior.beforeHit) return [];
        const once = typeof behavior.beforeHitOnce === 'function' ? behavior.beforeHitOnce(target) : behavior.beforeHitOnce;
        const key = once && JSON.stringify(['beforeHit', owner, once]);
        const claims = this.attackClaims.get(frame.id) ?? new Set<string>();
        if (key && claims.has(key)) return [];
        const steps = behavior.beforeHit({ attack: frame.attack, target, hit, attackId: frame.id }, view, owner);
        if (key && steps.length) {
          claims.add(key);
          this.attackClaims.set(frame.id, claims);
        }
        return steps;
      });
      if (before.length) {
        frame.preparedTarget = target;
        this.push('命中前', before, this.execution());
        return;
      }
    }
    const prevented = hit.crit !== false && this.behaviors((behavior, view, owner) =>
      behavior.preventCritical?.(frame.attack, target, view, owner) ? [true] : []).length > 0;
    const resolvedHit = prevented ? { ...hit, crit: false } : hit;
    const adjustment = damageAdjustments(this.store.view(), this.profiles, frame.attack, resolvedHit, target);
    const chance = criticalChance(this.store, frame.attack.actor, resolvedHit, adjustment);
    this.chance(`${frame.label} · 第 ${number} 段 · ${target} · 暴击`, chance, (critical) => {
      const id = 'damage:' + ++this.id;
      const { detail, facts } = resolveHit(this.store, this.profiles, frame.attack, resolvedHit, target, frame.id, number, critical,
        id, settlement, transfer, adjustment);
      frame.targets.add(target);
      if (detail.hpBefore > 0 && detail.hpAfter === 0) defeats?.set(target, detail.actor);
      if (receiver && detail.hpBefore > 0 && detail.hpAfter === 0 && !defeats)
        protecting?.transferDefeats?.set(target, detail.actor);
      if (transfer && protecting?.transferDefeats) {
        this.collectDefeats(protecting.transferDefeats, facts.filter(fact => fact.hp?.kind === 'damageTransfer'));
      }
      this.publish(facts);
      this.recordDamage(frame.label, frame.id, detail);
      const steps: Instruction[] = [];
      const damageResults: BattleDamageTrace[] = [detail];
      this.accountReduction(frame, detail.toughness, number, target, frame.attack.actor, frame.attack.element, id, steps, damageResults, defeats);
      const after = hit.after;
      if (after) steps.push({ kind: 'compute', run: (view) => alive(this.store.current(), target) ? after(view, target) : [] });
      if (!frame.attack.trueDamage) {
        const afterDamage = this.store.view().entities.filter(isLiving).flatMap(({ definition }) => {
          const profile = this.profile(definition.profile);
          return [profile, ...(profile.behaviors ?? [])].flatMap(behavior => behavior.afterDamage
            ? [behavior.afterDamage.bind(behavior)] : []).map(run => ({ run, owner: definition.id }));
        });
        if (afterDamage.length > 0) steps.push({
          kind: 'compute', run: view => damageResults.flatMap(result =>
            afterDamage.flatMap(({ run, owner }) => run(result, frame.attack, view, owner))),
        });
        steps.push(...this.modifierDamageCallbacks(damageResults));
      }
      if (steps.length > 0) this.push('命中后', steps, { ...this.execution(), hit: number });
    });
  }

  private accountReduction(frame: AttackFrame, trace: ToughnessTrace, number: number, target: string,
    actor: string, element: Attack['element'], id: string, steps: Instruction[], damageResults: BattleDamageTrace[],
    defeats?: Map<string, string>): void {
    if (trace.base === 0) return;
    const defender = entityAt(this.store.current(), target);
    const record: ToughnessRecord = { ...trace, attack: frame.id, hit: number, cause: id, source: actor,
      target, phase: defender.phase ?? 1, element };
    frame.records.push(record);
    if (trace.potential > 0 && trace.reason !== 'lethal') frame.pendingRecord = record;
    const broke = !trace.brokenBefore && trace.brokenAfter;
    const extraBroke = trace.extraApplied > 0 && trace.extraAfter === 0;
    for (const layer of ['normal', 'extra'] as const) {
      if (layer === 'normal' ? !broke : !extraBroke) continue;
      if (!alive(this.store.current(), target) &&
          !(frame.attack.deferDefeat === 'chain' && defeats?.has(target))) continue;
      this.apply(id, this.behaviors((behavior, view, owner) =>
        behavior.beforeBreakDamage?.({ actor, target, element, kind: 'direct', layer }, view, owner) ?? []));
      const state = this.store.current();
      const { category } = frame.attack;
      const origin = { layer, ...captureBreak(this.store.view(),
        { actor, target, element, attack: frame.id, hit: number, cause: id }, entityAt(state, actor), entityAt(state, target)) };
      const damage = this.applyBreakDamage(origin, undefined, defeats !== undefined);
      if (damage) {
        if (damage.hpBefore > 0 && damage.hpAfter === 0) defeats?.set(target, damage.actor);
        steps.push({ kind: 'finishBreakHit', origin, category, damage: damage.id });
        damageResults.push(damage);
      }
    }
  }

  private conversionBatches(frame: AttackFrame, records: readonly ToughnessRecord[], scope: Conversion['scope']): ConversionBatch[] {
    if (frame.attack.damageKind === 'additional' || frame.attack.damageKind === 'dot' || frame.attack.trueDamage) return [];
    return [...new Set(records.map(r => r.target))].flatMap(target => {
      if (!alive(this.store.current(), target)) return [];
      const current = entityAt(this.store.current(), target);
      const relevant = records.filter(r => r.target === target && r.phase === (current.phase ?? 1));
      return this.behaviors((behavior, view, provider) => {
        const conversions = behavior.conversions?.(frame.attack, target, view, provider, scope) ?? [];
        return conversions.filter(c => c.scope === scope).flatMap(conversion =>
          eligibleGroups(relevant, conversion).map(group => ({ provider, conversion, records: group })));
      });
    }).sort((a, b) => (a.conversion.order ?? 0) - (b.conversion.order ?? 0));
  }

  private convert(frame: AttackFrame, batch: ConversionBatch): void {
    // Snapshot once for the whole source. Earlier conversions may have removed targets.
    const { multiplierAtStart } = batch.conversion;
    if (multiplierAtStart) {
      const { provider, conversion } = batch;
      if (frame.conversionSample?.provider !== provider || frame.conversionSample.id !== conversion.id || conversion.scope === 'hit')
        frame.conversionSample = { provider, id: conversion.id, multiplier: multiplierAtStart(this.store.view()) };
      batch = { ...batch, conversion: { ...conversion, multiplier: frame.conversionSample.multiplier } };
    }
    const { actor, element } = batch.conversion;
    const { target, phase } = batch.records[0]!;
    const state = this.store.current();
    if (!alive(state, actor) || !alive(state, target) || !alive(state, batch.provider) ||
      phase !== (entityAt(state, target).phase ?? 1)) return;
    const id = 'damage:' + ++this.id;
    this.apply(id, this.behaviors((behavior, view, owner) =>
      behavior.beforeBreakDamage?.({ actor, target, element, kind: 'super-break' }, view, owner) ?? []));
    if (!alive(this.store.current(), target)) return;
    const { detail, facts } = resolveConversion(this.store, this.profiles, id, batch, !!frame.pendingDefeats);
    if (detail.hpAfter === 0) frame.pendingDefeats?.set(target, actor);
    this.publish(facts);
    this.recordDamage('超击破 · ' + batch.conversion.id, frame.id, detail);
    const after = [...this.behaviors((behavior, view, owner) => behavior.afterDamage?.(detail, frame.attack, view, owner) ?? []),
      ...this.modifierDamageCallbacks([detail])];
    if (after.length) this.push('超击破后', after, this.execution());
  }

  private closeToughness(frame: AttackFrame): boolean {
    if (frame.attack.damageKind === 'additional' || frame.attack.damageKind === 'dot' || frame.attack.trueDamage) return false;
    frame.closing ??= this.behaviors((behavior, view, owner) =>
      behavior.closingReductions?.(frame.attack, [...frame.targets], view, owner, frame.id, [...frame.implantedTargets]) ?? []);
    const reduction = frame.closing.shift();
    if (reduction) {
      const { source, target, amount, fixed, element, ignoreWeakness } = reduction;
      const state = this.store.current();
      if (!frame.targets.has(target) || !alive(state, source) ||
        !matchesAliveMask(entityAt(state, target), reduction.targetMask ?? 'alive')) return true;
      frame.closingCount = (frame.closingCount ?? 0) + 1;
      const number = (frame.hitOffset ?? 0) + frame.attack.hits.length + frame.closingCount;
      const id = 'reduction:' + ++this.id;
      const trace = planToughness(this.store.view(), entityAt(state, target), source, element, amount, ignoreWeakness ?? 0, fixed);
      this.commit(id, (draft, publish) => applyToughness(draft, publish, trace, source, target, id));
      const steps: Instruction[] = [];
      const damages: BattleDamageTrace[] = [];
      this.accountReduction(frame, trace, number, target, source, element, id, steps, damages, frame.pendingDefeats);
      this.record('reduction', '攻击后削韧', frame.id, { ...trace, source, target, element, hit: number, id });
      if (reduction.after?.length) this.apply(id, reduction.after);
      for (const damage of damages) steps.push(...this.behaviors((behavior, view, owner) =>
        behavior.afterDamage?.(damage, frame.attack, view, owner) ?? []));
      steps.push(...this.modifierDamageCallbacks(damages));
      if (steps.length) this.push('削韧后', steps, { ...this.execution(), hit: number });
      return true;
    }
    if (!frame.converted) {
      frame.converted = true;
      if (frame.records.length) {
        frame.batches = this.conversionBatches(frame, frame.records, 'attack');
        if (frame.batches.length) return true;
      }
    }
    return false;
  }

  private closeDeferredAttack(attack: AttackFrame, context: ExecutionContext, parent: AbilityFrame): void {
    const scope = { ...context, attack: attack.id, rootAttack: attack.id };
    if (attack.pendingDefeats?.size || attack.transferDefeats?.size ||
        this.behaviors(behavior => behavior.conversions || behavior.closingReductions ? [true] : []).length) {
      this.frames.push({ ...attack, context: scope, attack: { ...attack.attack, completion: 'chainEnd' } });
      return;
    }
    if (!this.attackCallbacks(attack, scope, parent)) this.finishAttack(attack, scope, parent);
  }

  private attackCallbacks(frame: AttackFrame, context: ExecutionContext, parent?: AbilityFrame): boolean {
    if (frame.attack.damageKind === 'additional' || frame.attack.damageKind === 'dot') return false;
    const view = this.store.view();
    const targets = [...frame.targets];
    const settlement = { attackId: frame.id, implantedTargets: [...frame.implantedTargets], pendingDefeats: [...(frame.pendingDefeats?.keys() ?? [])] };
    const callbacks = view.entities.flatMap(entity => {
      const { definition } = entity;
      const dying = entity.lifecycle === 'depleted' && frame.pendingDefeats?.has(definition.id);
      if (!isLiving(entity) && !dying) return [];
      const profile = this.profile(definition.profile);
      return [profile, ...(profile.behaviors ?? [])].flatMap(behavior =>
        dying && !behavior.afterAttackWhileDying ? [] : behavior.afterAttack?.(view, frame.attack, targets, definition.id, settlement) ?? []);
    });
    if (callbacks.length === 0) return false;
    frame.finishing = true;
    this.finishAttack(frame, context, parent);
    this.push('攻击结束', callbacks, context);
    return true;
  }

  private finishAttack(frame: AttackFrame, context: ExecutionContext, parent?: AbilityFrame): void {
    if ([...this.store.current().modifiers.values()].some(m => m.repeatRecovery?.pendingAttack === frame.id)) {
      this.commit(frame.id, (draft, publish) => finishRecovery(draft, frame.id, publish), context);
    }
    if (frame.attack.damageKind === 'additional' || frame.attack.damageKind === 'dot') return;
    this.commit(frame.id, (draft, publish) => {
      for (const id of frame.entanglements) {
        const modifier = draft.modifiers.get(id);
        if (!modifier || !frame.targets.has(modifier.holder) || (modifier.stacks ?? 1) >= 5) continue;
        if (!this.definition.legacyInactiveEntanglementRefresh && !alive(draft, modifier.holder)) continue;
        applyEffect(draft, { kind: 'modifier', modifier: { ...modifier, stacks: (modifier.stacks ?? 1) + 1 } }, frame.id, publish);
      }
      publish({
        ...(frame.records.length ? { toughnessRecords: frame.records.slice() } : {}),
        kind: 'attackEnded', actor: frame.attack.actor, attack: frame.id, category: frame.attack.category, targets: [...frame.targets],
        ...(frame.attack.categoryAliases?.length ? { categoryAliases: frame.attack.categoryAliases } : {}),
        ...(frame.attack.followUpTarget === undefined ? {} : { target: frame.attack.followUpTarget }),
      });
    }, context);
    if (parent) parent.insertion = { kind: 'attackEnd', attack: frame.id };
  }

  private behaviors<T>(read: (behavior: import('./types.js').ProfileBehavior, view: BattleView, owner: string) => readonly T[]): T[] {
    const view = this.store.view();
    return view.entities.filter(isLiving).flatMap(({ definition }) => {
      const profile = this.profile(definition.profile);
      return [profile, ...profile.behaviors ?? []].flatMap(behavior => read(behavior, view, definition.id));
    });
  }

  private modifierDamageCallbacks(results: readonly BattleDamageTrace[]): Step[] {
    const active = this.store.current().modifiers.values();
    return [...active].some(modifier => modifier.damageSettled && results.some(({ actor }) => actor === modifier.holder))
      ? [{ kind: 'compute', run: view => results.flatMap(result => view.modifiers.flatMap(modifier =>
        modifier.holder === result.actor ? modifier.damageSettled?.(result, view) ?? [] : [])) }] : [];
  }

  private applyBreakDamage(origin: BreakOrigin, modifier?: Modifier, deferDefeat = false): BreakDamageTrace | undefined {
    const id = 'damage:' + ++this.id;
    const resolved = resolveBreak(this.store, this.profiles, origin, id, modifier, deferDefeat);
    if (!resolved) return;
    this.publish(resolved.facts);
    const label = origin.coefficient !== undefined ? '附加击破伤害'
      : modifier ? '弱点击破 · ' + modifier.name : breakElements[origin.element] + '击破';
    this.recordDamage(label, modifier?.id ?? origin.cause, resolved.detail);
    return resolved.detail;
  }

  private finishBreakHit(origin: BreakOrigin, category: Attack['category'], damage: string): void {
    const { target, actor, element } = origin;
    const state = this.store.current();
    const notify = () => this.commit(damage, (_draft, publish) => {
      publish({ kind: 'toughnessBroken', actor, target, category, attack: origin.attack, damageId: damage, breakLayer: origin.layer ?? 'normal' });
    });
    if (!alive(state, target) || origin.layer === 'extra' && entityAt(state, target).extraToughness?.onBreak === 'damageOnly') {
      notify();
      return;
    }
    this.apply(damage, [{ kind: 'breakDelay', reason: 'base', targets: [{ entity: target, ratio: -0.25 }] }]);
    const attacker = entityAt(state, actor);
    const probability = breakProbability(this.store.view(), origin, attacker, entityAt(state, target));
    this.chance(breakStatusName(element) + ' · 效果命中', probability, (applied) => {
      if (applied && alive(this.store.current(), target)) {
        const view = this.store.view();
        const latest = this.store.current();
        const snapshot = captureBreak(view, origin, entityAt(latest, actor), entityAt(latest, target));
        this.apply(damage, breakStatus(view, snapshot, entityAt(latest, target)));
      }
      notify();
    });
  }

  private settleTurnStart(actor: string): void {
    if (!alive(this.store.current(), actor)) return;
    const state = this.store.current();
    const turns = entityAt(state, actor).turns;
    const due = [...state.modifiers.values()].filter(({ lifetime }) =>
      lifetime?.entity === actor && lifetime.boundary === 'start' && (lifetime.firstTurn ?? 0) <= turns);
    const profile = this.profile(entityAt(state, actor).definition.profile);
    this.push('自然回合开始结算', [
      ...[profile, ...(profile.behaviors ?? [])].flatMap(b => b.onNaturalStart?.(this.store.view(), actor) ?? []),
      ...due.filter(({ breakEffect }) => breakEffect && breakEffect.element !== 'imaginary')
        .map(({ id }): Instruction => ({ kind: 'tickBreakStatus', modifier: id })),
      { kind: 'expireTurnStart', actor, modifiers: due.map(({ id }) => id) },
      { kind: 'recoverToughness', actor },
    ]);
  }

  private tickBreakStatus(id: string): void {
    const modifier = this.store.current().modifiers.get(id);
    if (!modifier?.breakEffect || !alive(this.store.current(), modifier.holder)) return;
    const detail = this.applyBreakDamage(modifier.breakEffect, modifier);
    if (detail) {
      const callbacks = this.modifierDamageCallbacks([detail]);
      if (callbacks.length) this.push('击破状态伤害后', callbacks);
    }
    if (modifier.breakEffect.element === 'ice' && alive(this.store.current(), modifier.holder)) {
      this.blockedTurn = true;
      this.frozenTurn = true;
      this.skipNatural('冻结');
      this.apply(id, [{ kind: 'thawAdvance', targets: [{ entity: modifier.holder, ratio: 0.5 }] }]);
    }
  }

  private expireTurnStart(actor: string, ids: readonly string[], cause: string): void {
    if (ids.length === 0 || !alive(this.store.current(), actor)) return;
    this.commit(cause, (draft, publish) => {
      for (const id of ids) {
        const modifier = draft.modifiers.get(id);
        if (modifier) consumeModifierTurn(draft, modifier, publish);
      }
    });
  }

  private recoverToughness(actor: string, cause: string, forced = false): void {
    const entity = entityAt(this.store.current(), actor);
    const toughness = entity.definition.toughness ?? 0;
    if (entity.hp <= 0 || !isBroken(entity) || toughness === 0 || (!forced && this.frozenTurn)) return;
    if (!forced) {
      const [delay] = this.behaviors((behavior, view, owner) => {
        const steps = behavior.delayBreakRecovery?.(view, owner, actor);
        return steps?.length ? [{ owner, steps }] : [];
      });
      if (delay) {
        this.blockedTurn = true;
        this.apply(cause, [{
          kind: 'advanceBatch', targets: [{ entity: actor, ratio: 1 }], adjustCurrentTurn: true,
        }]);
        this.commit(cause, (_draft, publish) => publish({
          kind: 'toughnessRecoveryDelayed', actor: delay.owner, target: actor,
        }));
        this.skipNatural('击破恢复延后');
        this.push('击破恢复延后', delay.steps);
        return;
      }
    }
    this.commit(cause, (draft, publish) => {
      const recovered = { ...entity, toughness, weaknessBroken: false };
      const extra = entity.extraToughness;
      if (extra?.recovery === 'unresolved') throw new Error('未确认额外韧性恢复规则');
      if (extra?.recovery === 'restore') recovered.extraToughness = { ...extra, remaining: extra.maximum };
      else delete recovered.extraToughness;
      putEntity(draft, recovered);
      publish({ kind: 'toughnessChanged', target: actor, amount: toughness, reason: 'recovered' });
    });
  }

  private currentRequest(id: string | undefined): RequestRecord | undefined {
    return this.store.current().requests.find((entry) => entry.id === id && activeRequest(entry));
  }

  private requestEligible(entry: RequestRecord): boolean {
    const { actor, request } = entry;
    if (this.store.current().entities.get(actor)?.temporaryDepartures !== undefined) return false;
    if (entry.phaseRecovery !== undefined) return canRecoverPhase(entityAt(this.store.current(), actor), entry);
    const actorPolicy = request.actorPolicy ?? 'ready';
    if (actorPolicy === 'ready' && this.inactive(actor)) return false;
    if (actorPolicy === 'living' && !alive(this.store.current(), actor)) return false;
    return request.eligible?.(this.store.view()) ?? true;
  }

  private updateRequestStage(entry: RequestRecord, stage: 'preparing' | 'targeting'): void {
    this.commit(entry.id, (draft) => { updateRequest(draft, entry.id, stage); });
    this.record(stage === 'preparing' ? 'requestPreparing' : 'requestTargeting', entry.label, entry.id,
      { source: entry.cause, kind: entry.kind });
  }

  private cancelRequest(entry: RequestRecord, reason: string): void {
    this.apply(entry.id, [{ kind: 'cancelRequest', id: entry.id, reason }]);
  }

  private beginRequest(entry: RequestRecord | undefined, cause: string, intent?: Intent, context = this.execution()): void {
    const root = this.frames.findLast((frame): frame is AbilityFrame => frame.kind === 'ability' &&
      frame.actionRoot !== undefined && frame.context.action === context.action &&
      (entry ? frame.requestRoot === entry.id : frame.actionRoot === 'natural' || frame.actionRoot === 'member'));
    if (root) root.started = true;
    this.commit(cause, (draft, publish) => {
      if (entry) {
        updateRequest(draft, entry.id, 'executing');
        if (entry.kind === 'extra') {
          publish({ kind: 'extraTurnStarted', actor: entry.actor, request: entry.id, turn: `extraTurn:${entry.sequence}` });
        }
        if (entry.kind === 'ability' && entry.request.observeAbilityStart) {
          publish({ kind: 'insertAbilityStarted', actor: entry.actor, request: entry.id,
            ...(entry.request.holderModifiers ? { holderModifiers: entry.request.holderModifiers } : {}) });
        }
      }
      if (root && context.action) publish({ kind: 'actionStarted', action: context.action, ...(context.actor ? { actor: context.actor } : {}),
        ...(context.turn ? { turn: context.turn } : {}), ...(context.request ? { request: context.request } : {}) });
      if (intent) {
        const { actor, skill, target } = intent;
        if (skill.energyCost !== undefined) applyEffect(draft, { kind: 'energy', entity: actor, amount: -skill.energyCost }, cause, publish);
        publish({ kind: 'skillStarted', actor, category: skill.category, skill: skill.id, skillName: skill.name,
          ...(entry ? { request: entry.id } : {}), ...(target === undefined ? {} : { target }) });
      }
    }, context);
    if (entry) this.record('requestStarted', entry.label, entry.id, { source: entry.cause, kind: entry.kind }, context);
  }

  private finishRequest(id: string, context: ExecutionContext): void {
    const entry = this.currentRequest(id);
    if (!entry) return;
    if (entry.stage !== 'executing') {
      this.cancelRequest(entry, '没有开始执行');
      return;
    }
    this.commit(entry.id, (draft, publish) => {
      updateRequest(draft, entry.id, 'completed');
      if (entry.kind === 'extra') {
        publish({ kind: 'extraTurnEnded', actor: entry.actor, request: entry.id, turn: `extraTurn:${entry.sequence}` });
      }
    }, context);
    this.record('requestCompleted', entry.label, entry.id, { source: entry.cause, kind: entry.kind }, context);
  }

  private executionProtected(): boolean {
    return this.frames.some((frame) => frame.kind === 'attack' || frame.exclusive ||
      frame.kind === 'ability' && frame.deferredAttack !== undefined);
  }

  private requestCandidates(insertion: Insertion): readonly RequestRecord[] {
    const protectedExecution = this.executionProtected();
    const waiters = this.store.current().requests.filter(({ stage }) => stage === 'queued');
    if (insertion.kind === 'waveEnd') return waiters.filter(({ phase }) => phase === 'waveEnd')
      .toSorted((a, b) => a.sequence - b.sequence);
    const attached = insertion.attack ? waiters.filter(({ phase }) => typeof phase === 'object' && phase.afterAttack === insertion.attack) : [];
    const clearing = this.clearingWave === this.store.current().wave;
    const ordinary = protectedExecution || insertion.kind === 'attackEnd' ? [] : waiters.filter(({ phase, request }) =>
      !(clearing && request.acrossWave === 'retain') &&
      (phase === 'open' || phase === 'actionEnd' && (insertion.kind === 'actionEnd' || insertion.kind === 'idle')));
    return [...attached, ...ordinary].toSorted((a, b) => a.sequence - b.sequence);
  }

  private readyRequests(insertion: Insertion): readonly RequestRecord[] {
    return this.requestCandidates(insertion).filter(entry => this.canStart(entry))
      .toSorted((a, b) => priorities[a.priority] - priorities[b.priority] || a.sequence - b.sequence);
  }

  private requestSkill({ request, actor, phaseRecovery }: RequestRecord): Skill | undefined {
    if (request.skill === undefined) return;
    if (phaseRecovery !== undefined)
      return {
        id: request.skill, name: request.label, category: 'skill', insertOnly: true, plan: () => [],
        targets: view => view.entities.filter(entity =>
          entity.definition.id === actor && matchesAliveMask(entity, 'aliveOrLimbo'))
          .map(entity => ({ id: actor, label: entity.definition.name })),
      };
    return this.profile(entityAt(this.store.current(), actor).definition.profile).skills.find(({ id }) => id === request.skill);
  }

  private canStart(entry: RequestRecord, skill = this.requestSkill(entry)): boolean {
    const policy = entry.request.targetPolicy;
    if (policy?.fallback === 'abort' && (!skill || !skillTargets(this.store.view(), entry.actor, skill)
      ?.some(option => option.id === policy.original))) return false;
    return this.requestEligible(entry) &&
      (entry.request.skill === undefined || skill !== undefined && this.legal(entry.actor, skill, undefined, entry));
  }

  private actionOrder(): ActionOrderProjection {
    const frame = this.frames.at(-1);
    const window = this.pending?.window;
    const boundary = this.completedBoundary;
    const context = window?.context ?? boundary ?? this.execution();
    const insertion = boundary || window?.kind === 'postAction' ? { kind: 'actionEnd' } as const :
      window?.ultimate === 'interrupt' ? { kind: 'resumeInput' } as const :
        !frame ? { kind: 'idle' } as const : frame.kind === 'ability' ? frame.insertion : undefined;
    const ready = insertion ? this.readyRequests(insertion) : [];
    const protectedExecution = this.executionProtected();
    const requests = this.store.view().requests;
    const readyIds = new Set(ready.map(({ id }) => id));
    const byId = new Map(requests.map((request) => [request.id, request]));
    const pending = [...ready.map(({ id }) => byId.get(id)!), ...requests.filter(({ id }) => !readyIds.has(id))]
      .map((request) => {
        const entry = this.currentRequest(request.id)!;
        const eligible = request.stage === 'queued' && this.canStart(entry);
        const runnable = eligible && readyIds.has(request.id) && !window;
        const waiting = runnable ? undefined : request.stage !== 'queued' ? request.stage :
          !eligible ? '当前资格不足' : protectedExecution ? '执行保护中' : window ? '等待输入' : typeof request.phase === 'object' ?
            `等待攻击 ${request.phase.afterAttack}` : request.phase === 'actionEnd' ? '等待行动结束' :
              request.phase === 'waveEnd' ? '等待波次清除' : '等待插入边界';
        return { ...request, runnable, ...(waiting === undefined ? {} : { waiting }) };
      });
    const suspended = [...new Map(this.frames.filter(({ context: parent }) =>
      parent.action && parent.action !== context.action && this.suspendedActions.has(parent.action))
      .map(({ context: parent }) => [parent.action, parent])).values()];
    const natural = this.natural?.turn && this.natural.actor ? {
      id: this.natural.turn, actor: this.natural.actor,
      suspended: context.naturalTurn === this.natural.turn && (context.turn !== this.natural.turn || !!context.request),
      subsequent: pending.filter(({ kind, actor, stage }) => kind === 'extraAction' && actor === this.natural?.actor &&
        stage !== 'executing').map(({ id, sequence, label }) => ({ action: 'insertedAction:' + sequence, request: id, label })),
    } : undefined;
    return {
      ...(natural ? { naturalTurn: natural } : {}),
      ...(frame || boundary || window && context.action ? { current: {
        context,
        label: window?.label ?? (boundary ? '行动完成' : frame?.label ?? ''),
        phase: window?.origin ?? (boundary ? 'completed' : frame?.kind === 'attack' ? 'attack' : 'executing'),
      } } : {}),
      cycleRemainingAV: this.store.current().timeline.cycleRemainingAV,
      suspended, pending, natural: this.store.current().timeline.project(),
    };
  }

  private request(insertion: Insertion): boolean {
    const candidates = this.requestCandidates(insertion);
    const ready = this.readyRequests(insertion);
    const next = ready[0];
    if (!next) {
      const stale = candidates[0];
      if (stale) {
        this.cancelRequest(stale, '请求已失去执行资格');
        return true;
      }
    }
    if (!next) return false;

    const { request } = next;
    const skill = this.requestSkill(next);
    if (!this.canStart(next, skill)) {
      this.cancelRequest(next, '请求已失去执行资格');
      return true;
    }

    const steps = request.steps ? [{ kind: 'beginRequest', id: next.id } as const, ...request.steps]
      : skill ? [{ kind: 'prepareSkill', actor: next.actor, skill } as const]
        : [{ kind: 'selectSkill', actor: next.actor } as const];
    this.updateRequestStage(next, 'preparing');
    const parent = this.frames.at(-1);
    const resumed = parent?.context;
    const standalone = request.scope !== 'attached' && typeof request.phase !== 'object';
    const turnActor = next.kind === 'extra' ? next.actor : resumed?.turnActor ?? this.natural?.actor;
    const frame = this.push(next.label, steps, standalone ? {
      ...(this.natural ? { naturalTurn: this.natural.turn!, naturalActor: this.natural.actor! } : {}),
      ...(turnActor ? { turnActor } : {}),
      ...(resumed?.action ? { parentAction: resumed.action } : {}),
      ...(next.kind === 'extra' ? { turn: `extraTurn:${next.sequence}` } :
        (resumed?.turn ?? this.natural?.turn) ? { turn: (resumed?.turn ?? this.natural?.turn)! } : {}),
      action: `insertedAction:${next.sequence}`, actionKind: next.kind, actor: next.actor, request: next.id, requestKind: next.kind,
    } : { ...resumed, actor: next.actor, request: next.id, requestKind: next.kind });
    if (standalone && parent && resumed?.action && !this.suspendedActions.has(resumed.action)) {
      this.suspendedActions.add(resumed.action);
      this.record('actionSuspended', next.label, next.id, { child: frame.context.action, position: parent.position }, resumed);
    }
    if (standalone) {
      frame.actionRoot = 'inserted';
      this.record('actionPlanned', next.label, next.id, { source: next.cause }, this.execution());
    }
    frame.requestRoot = next.id;
    frame.exclusive = request.exclusive ?? next.kind === 'ultimate';
    return true;
  }

  private skipNatural(reason: string): void {
    const actor = this.natural?.actor;
    if (!actor || !this.natural?.action || this.skippedNatural) return;
    this.skippedNatural = true;
    const context = this.natural;
    this.commit('naturalActionSkipped', (draft, publish) => {
      draft.timeline.unlock(actor);
      publish({ kind: 'actionSkipped', actor, action: context.action!, turn: context.turn!, reason });
    }, context);
  }

  private timeline(): void {
    const state = this.store.current();
    const active = state.active;
    if (active) {
      const turn = this.natural!;
      const context = { ...turn, action: 'system:' + turn.turn + ':end', actionKind: 'system' as const, parentAction: turn.action! };
      this.commit('naturalTurnEnd', (draft, publish) => {
        const { turns } = entityAt(draft, active);
        draft.timeline.unlock(active);
        delete draft.active;
        for (const modifier of draft.modifiers.values()) {
          const life = modifier.lifetime;
          if (life?.entity !== active || life.boundary === 'start' || (life.firstTurn ?? 0) > turns) continue;
          consumeModifierTurn(draft, modifier, publish);
        }
        publish({ kind: 'turnEnded', actor: active, turn: context.turn! });
      }, context);
      this.record('turnEnded', '自然回合结束', 'naturalTurnEnd', undefined, context);
      this.natural = undefined;
      this.checkpointDue = { boundary: 'turnEnd', action: context.action };
      return;
    }
    const objective = this.definition.nodeObjective;
    const timeLimit = objective?.kind === 'complete-waves' && objective.timeLimit.kind === 'action-value'
      ? objective.timeLimit.max : undefined;
    const next = state.timeline.next(timeLimit !== undefined);
    const budget = this.definition.nodeActionBudget;
    const endsAt = Math.min(timeLimit ?? Infinity, budget ?? Infinity);
    const countdownDue = next.cycle && endsAt === timeLimit && state.timeline.isAtOrAfterAV(next.at, endsAt);
    if (countdownDue || Number.isFinite(endsAt) && state.timeline.isAfterAV(next.at, endsAt)) {
      const reason = endsAt === timeLimit ? 'game-time-limit' : 'action-budget';
      this.commit(reason, (draft) => draft.timeline.moveToAV(endsAt));
      this.nodeEnd = reason;
      this.terminal(reason === 'game-time-limit' ? 'defeat' : 'blocked', { reason });
      return;
    }
    if (next.cycle) {
      this.commit('cycle', (draft, publish) => {
        draft.timeline.startCycle();
        draft.cycle++;
        if (this.definition.fieldListeners?.some(listener => listener.kind === 'cycleStarted')) {
          publish({ kind: 'cycleStarted', amount: draft.cycle });
        }
      });
      const action = `system:cycle:${state.cycle + 1}`;
      this.record('cycle', `第 ${state.cycle + 1} 轮`, 'cycle', undefined, { action, actionKind: 'system' });
      this.saveCheckpoint('cycle', action, { action, actionKind: 'system' });
      return;
    }
    const previousAV = state.timeline.av;
    const { entity: actor, id: action } = next.candidates[0]!;
    const upcomingTurn = entityAt(state, actor).turns + 1;
    this.blockedTurn = this.store.view().modifiers.some(({ holder, blocksAction, breakEffect, lifetime }) =>
      holder === actor && blocksAction && !breakEffect && !(lifetime?.entity === actor &&
        lifetime.boundary === 'start' && lifetime.turns === 1 && (lifetime.firstTurn ?? 0) <= upcomingTurn));
    this.frozenTurn = false;
    this.skippedNatural = false;
    const turn = `turn:${++this.turnId}`;
    const context = { turn, turnActor: actor, naturalTurn: turn, naturalActor: actor, actor, action, actionKind: 'natural' as const };
    this.natural = context;
    this.commit('naturalTurnStart', (draft, publish) => {
      draft.timeline.move(next.at);
      if (draft.timeline.begin(actor) !== action) throw new Error('自然行动已失效');
      const entity = entityAt(draft, actor);
      if (this.profile(entity.definition.profile).naturalActionByRequest) draft.timeline.unlock(actor);
      putEntity(draft, { ...entity, turns: entity.turns + 1 });
      draft.active = actor;
      publish({ kind: 'turnStarted', actor, turn });
    }, context);
    this.record('turnStarted', actor, 'naturalTurnStart', { delta: this.store.view().av - previousAV }, context);
    this.push('自然行动', [{ kind: 'settleTurnStart', actor }, { kind: 'selectSkill', actor, natural: true }],
      context).actionRoot = 'natural';
  }

  private finishFrame(frame: AbilityFrame): void {
    const context = this.execution();
    if (frame.deferredAttack) {
      const attack = frame.deferredAttack;
      delete frame.deferredAttack;
      this.closeDeferredAttack(attack, context, frame);
      return;
    }
    this.frames.pop();
    if (context.action === 'system:opening' && this.frames.length === 0) {
      this.checkpointDue = { boundary: 'opening', action: context.action };
    }
    if (context.action && /^system:wave:\d+$/.test(context.action) &&
        this.frames.at(-1)?.context.action !== context.action) {
      this.checkpointDue = { boundary: 'wave', action: context.action };
    }
    if (frame.compound) this.commit(frame.id, (_draft, publish) => publish({
      kind: 'compoundEnded', reason: frame.label, ...(context.actor ? { actor: context.actor } : {}),
    }), context);
    if (frame.compound) this.record('compoundCompleted', frame.label, frame.id, {
      completed: [...frame.compound.completed], damage: frame.compound.damage, hpLoss: frame.compound.hpLoss,
    }, context);
    if (frame.actionRoot === 'member' && frame.started) this.compoundFrame(context.compound)!.completed.push(context.actor!);
    if (frame.requestRoot) this.finishRequest(frame.requestRoot, context);
    const parent = this.frames.at(-1);
    if (frame.actionRoot && frame.started) {
      this.commit('actionCompleted', (draft, publish) => {
        if (frame.actionRoot === 'natural') draft.timeline.unlock(context.actor!);
        publish({ kind: 'actionCompleted', action: context.action!, actor: context.actor!,
          ...(context.turn ? { turn: context.turn } : {}), ...(context.request ? { request: context.request } : {}) });
      }, context);
      this.completedBoundary = context;
    } else if (frame.exclusive && parent?.kind === 'ability') {
      parent.insertion ??= { kind: 'exclusiveEnd' };
    }
  }

  private actionBoundary(): boolean {
    const context = this.completedBoundary;
    if (!context) return false;
    const parent = this.frames.at(-1);
    if (parent?.kind === 'ability') parent.insertion = { kind: 'actionEnd' };
    const state = this.store.current();
    const recovery = state.requests.find(entry => entry.id === context.request)?.phaseRecovery;
    const restored = recovery !== undefined && context.actor !== undefined &&
      entityAt(state, context.actor).phase === recovery + 1 ? recovery + 1 : undefined;
    this.saveCheckpoint(restored === undefined ? 'action' : 'phase', context.action!, context);
    this.completedBoundary = undefined;
    if (restored !== undefined) {
      const end = this.definition.stopAfterPhase;
      const wave = state.wave;
      if (end?.wave === wave && end.entity === context.actor && end.phase === restored) {
        this.terminal('scenarioCompleted', { wave, phase: end.phase, entity: end.entity });
        return true;
      }
    }
    if (!this.executionProtected() && this.ultimateOptions().length) {
      this.open('postAction', '行动后 · 终结技', [{ id: 'continue', label: '继续' }], () => {},
        { origin: 'postAction', ultimate: 'queue' }, context.actor, context);
      return true;
    }
    return false;
  }

  private terminal(status: BattleStatus, detail?: unknown): void {
    this.status = status;
    const action = `system:${status}`;
    this.record(status, status, 'battle', detail, { action, actionKind: 'system' });
    this.saveCheckpoint('terminal', action, { action, actionKind: 'system' });
  }

  private drainWaveEnd(): boolean {
    const state = this.store.current();
    // A wave-end reaction may summon a new opponent and abort the clear.
    if (this.teamContestsEncounter('enemy')) {
      if (this.clearingWave === state.wave) {
        // Finish the reactions already queued for this boundary before resuming combat.
        if (this.request({ kind: 'waveEnd' })) return true;
        this.clearingWave = 0;
      }
      return false;
    }
    if (this.clearingWave !== state.wave) {
      this.clearingWave = state.wave;
      this.commit('waveEnd', (_draft, publish) => publish({ kind: 'waveClearing', amount: state.wave }));
      return true;
    }
    if (this.request({ kind: 'waveEnd' })) return true;
    const hasNext = state.wave !== this.definition.stopAfterWave && !!this.definition.nextWaves?.[state.wave - 1];
    const stale = state.requests.find(entry => entry.stage === 'queued' &&
      (typeof entry.phase === 'object' || entry.request.acrossWave === 'cancel' ||
       (!hasNext && (entry.request.acrossWave === 'retain' || entry.kind === 'ultimate' || entry.kind === 'followUp'))));
    if (!stale && !hasNext) {
      const marker = [...state.modifiers.values()].find(m => m.clearOnFinalWave);
      if (marker) {
        this.apply('waveEnd', [{ kind: 'removeModifier', id: marker.id, reason: 'finalWave' }]);
        return true;
      }
    }
    if (!stale) return false;
    this.cancelRequest(stale, '波次清除后请求已失效');
    return true;
  }

  private advanceWave(): boolean {
    const state = this.store.current();
    const wave = state.wave;
    const next = this.definition.nextWaves?.[wave - 1];
    const studyStop = wave === this.definition.stopAfterWave;
    if ((!next && !studyStop) || this.teamContestsEncounter('enemy') ||
        this.definition.nodeObjective !== undefined && !this.partyContestsEncounter()) return false;
    const action = `system:wave:${wave + 1}`;
    const context: ExecutionContext = { action, actionKind: 'system' };
    this.record('waveCleared', `第 ${wave} 波清除`, 'battle', { wave }, { action: `system:waveCleared:${wave}`, actionKind: 'system' });
    this.saveCheckpoint('wave', `system:waveCleared:${wave}`);
    if (studyStop) {
      this.terminal('scenarioCompleted', { wave });
      return true;
    }
    if (!next) return false;
    this.commit('waveTransition', (draft, publish) => {
      for (const { definition, departed } of draft.entities.values()) {
        if (definition.team === 'enemy' && !departed) {
          applyEffect(draft, { kind: 'depart', entity: definition.id, reason: 'waveTransition' }, 'waveTransition', publish, context);
        }
      }
      for (const request of draft.requests) {
        if (activeRequest(request) && request.stage !== 'executing' &&
            (!alive(draft, request.actor) || request.request.acrossWave === 'cancel')) {
          applyEffect(draft, { kind: 'cancelRequest', id: request.id, reason: 'waveTransition' }, 'waveTransition', publish, context);
        }
      }
      const reset = new Set([...draft.entities.values()]
        .filter(unit => isActive(unit) && unit.definition.waveProgress !== 'preserve')
        .map(({ definition }) => definition.id));
      draft.timeline.resetForWave(reset);
      draft.wave++;
      for (const entity of next.entities) applyEffect(draft, { kind: 'spawn', entity }, 'waveTransition', publish, context);
      publish({ kind: 'waveStarted', amount: draft.wave });
    }, context);
    const phase = this.store.view().phase;
    this.record('waveStarted', `第 ${wave + 1} 波入场`, 'waveTransition',
      { wave: wave + 1, ...(phase === undefined ? {} : { phase }) }, context);
    this.push('波次入场', next.opening ?? [], context);
    return true;
  }

  private advanceOne(): void {
    if (this.status !== 'running') return;
    try {
      if (++this.tick > this.budget) {
        this.nodeEnd = 'execution-budget';
        throw new Error(`超出战斗执行预算 ${this.budget}` + (this.lastRulePath ? `，最近规则 ${this.lastRulePath}` : ''));
      }
      if (this.notify()) return;
      if (this.checkpointDue) {
        const { boundary, action } = this.checkpointDue;
        this.checkpointDue = undefined;
        this.saveCheckpoint(boundary, action, { action, actionKind: 'system' });
      }
      if (this.actionBoundary()) return;
      const frame = this.frames.at(-1);
      if (frame?.kind === 'ability' && frame.context.request && !this.currentRequest(frame.context.request)) {
        if (frame.actionRoot && frame.context.action) this.suspendedActions.delete(frame.context.action);
        this.frames.pop();
        return;
      }
      const insertion = !frame ? { kind: 'idle' } as const : frame.kind === 'ability' ? frame.insertion : undefined;
      // Only resume between members, after all hit, defeat and action callbacks drain.
      if (frame?.kind === 'ability' && frame.compound && frame.steps[frame.position]?.kind === 'member' &&
          !this.teamContestsEncounter('enemy') && this.definition.nextWaves?.[this.store.current().wave - 1]) {
        if (this.drainWaveEnd() || this.advanceWave()) return;
      }
      if (!frame && this.drainWaveEnd()) return;
      if (!frame && this.store.current().active === undefined && this.advanceWave()) return;
      if (insertion && this.request(insertion)) return;
      if (frame?.context.action && this.suspendedActions.delete(frame.context.action)) {
        this.record('actionResumed', frame.label, frame.id, { position: frame.position });
      }
      if (frame?.kind === 'attack') this.hit(frame);
      else if (frame) {
        delete frame.insertion;
        const instruction = frame.resume ?? frame.steps[frame.position++];
        delete frame.resume;
        if (instruction) this.runInstruction(instruction, frame);
        else this.finishFrame(frame);
      } else {
        if (this.store.current().active !== undefined) {
          this.timeline();
          return;
        }
        const { wave } = this.store.current();
        const objective = this.definition.nodeObjective;
        const moreWaves = !!this.definition.nextWaves?.[wave - 1];
        const partyPresent = this.partyContestsEncounter();
        if (!this.teamContestsEncounter('enemy') && (!objective || !moreWaves &&
            (objective.kind === 'complete-waves' || partyPresent))) {
          this.terminal(objective?.kind === 'complete-waves' || !objective && this.definition.nextWaves
            ? 'victory' : 'waveCleared', { wave });
        } else if (!partyPresent) this.terminal('defeat');
        else this.timeline();
      }
    } catch (error) {
      this.stop(error);
    }
  }
}
