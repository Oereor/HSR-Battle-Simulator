/* Immutable per snapshot. The inspection memo is private to its projection, never a reactive input. */
/* eslint-disable svelte/prefer-svelte-reactivity */
import { assemble, type BattleSession } from '../battle/assemble.js';
import { exportPortableReplay, restorePortableReplayAsync, type PortableReplay } from '../battle/portable-replay.js';
import { PlaybackProjection, type PlaybackNode } from '../battle/playback.js';
import { formationOccupants } from '../battle/formation.js';
import { isLiving } from '../battle/lifecycle.js';
import { definitionForReplay } from '../battle/scene.js';
import { BattleRuntime } from '../battle/runtime.js';
import type { BattleReplay } from '../battle/runtime.js';
import type { BattleCheckpoint, BattleDefinition, BattleSnapshot, EntityState, Mode, UltimateOption } from '../battle/types.js';
import type { Observation } from './research/exchange.js';
import { entityName } from './catalog.js';
import { portrait } from './art.js';
import { t } from './messages.js';

export interface BattleInspectorScenarios {
  readonly scenarios: readonly { readonly id: string; readonly replayId?: string; readonly label: string; readonly location?: string }[];
  readonly createDefinition: (scenarioId: string) => BattleDefinition;
  readonly initialScenario?: string;
}

export const tabs = ['history', 'damage', 'trace', 'observations', 'replay', 'settlement'] as const;

export function party(entities: readonly EntityState[]) {
  const allies = formationOccupants(entities, 'ally');
  // Some memosprites share HP or do not occupy a targeting slot. They still have an inspection identity.
  const summons = entities.filter(e => e.definition.team === 'ally' && e.definition.summoner && isLiving(e));
  const owners = allies.filter(e => !e.definition.summoner);
  return [
    ...owners.map(owner => [owner, ...summons.filter(e => e.definition.summoner === owner.definition.id)]),
    ...summons.filter(e => !owners.some(owner => e.definition.summoner === owner.definition.id)).map(e => [e]),
  ];
}

// Use the same visible left-to-right positions for cards and the live target picker.
// Never use these presentation numbers to identify an option or to determine eligibility.
function duplicateMarkers(entities: readonly EntityState[]) {
  const result = new Map<string, string>();
  for (const group of [formationOccupants(entities, 'enemy'), party(entities).flat()]) {
    group.forEach((unit, index) => {
      if (group.some(other => other !== unit && entityName(unit) === entityName(other)))
        result.set(unit.definition.id, t('slot', {slot:index + 1}));
    });
  }
  return result;
}

export class BattleController {
  genericSession = $state.raw<BattleSession>();
  readOnly = $state(false);
  loading = $state(false);
  loadProgress = $state(0);
  nodes = $state.raw<readonly PlaybackNode[]>([]);
  cursor = $state(-1);
  private settlementCursor = $state(-1);
  playing = $state(false);
  speed = $state(1);
  hitCursor = $state(-1);
  private projection = new PlaybackProjection(0);
  private timer?: ReturnType<typeof setTimeout>;
  private importAbort?: AbortController;
  private loadGeneration = 0;
  readonly registry?: BattleInspectorScenarios;
  definition: BattleDefinition;
  battle: BattleRuntime;
  live: BattleSnapshot = $state.raw()!;
  private historyCheckpoint = $state.raw<BattleCheckpoint>();
  actionId = $state<string>();
  explicitCheckpoint = $state(false);
  selectedId = $state<string>();
  tab = $state<typeof tabs[number]>();
  observations = $state.raw<Observation[]>([]);
  epoch = $state(0);
  session = $state(0);
  mode = $state<Mode>('seeded');
  seed = $state<number | undefined>(1);
  auto = $state(true);
  drawer = $state(false);
  error = $state('');
  scenario = $state('');
  view = $derived(this.readOnly ? 'replay' : this.historyCheckpoint || this.actionId ? 'history'
    : this.settlementCursor >= 0 ? 'settlement' : 'live');
  availableObservations = $derived(this.settlementCursor < 0 ? this.nodes : this.nodes.slice(0, this.settlementCursor + 1));
  revealedTrace = $derived(this.settlementCursor < 0 ? undefined : this.availableObservations.at(-1)?.checkpoint.trace);
  checkpoint = $derived.by(() => {
    const node = this.view === 'settlement' ? this.nodes[this.settlementCursor] : undefined;
    return node ? this.battle.checkpoint(node.checkpoint.id) : this.historyCheckpoint;
  });
  previousObservationIndex = $derived.by(() => {
    if (this.view === 'settlement') return this.settlementCursor - 1;
    if (this.view === 'live') return this.availableObservations.length - 1;
    if (this.cursor >= 0) return this.cursor - 1;
    const trace = this.checkpoint?.trace;
    return trace === undefined ? -1 : this.availableObservations.findLastIndex(node => node.checkpoint.trace < trace);
  });
  snapshot = $derived(this.checkpoint?.snapshot ?? this.live);
  currentNode = $derived(this.view === 'settlement' ? this.nodes[this.settlementCursor]
    : this.view === 'live' ? this.nodes.at(-1)
    : this.checkpoint ? this.nodes[this.cursor] : undefined);
  canOperate = $derived(this.view === 'live' && !this.loading);

  static fromSession(session: BattleSession) {
    const model = new BattleController(session.definition);
    model.genericSession = session;
    model.seed = session.configuration.seed ?? 1;
    model.mode = 'seeded';
    model.battle = session.runtime;
    model.refresh();
    return model;
  }

  exportReplay(): PortableReplay | BattleReplay {
    return this.genericSession ? exportPortableReplay({ ...this.genericSession, runtime: this.battle }) : this.battle.exportReplay();
  }

  async loadPortable(replay: PortableReplay) {
    this.importAbort?.abort();
    const abort = new AbortController();
    this.importAbort = abort;
    const generation = ++this.loadGeneration;
    this.loading = true;
    this.loadProgress = 0;
    try {
      const candidate = await restorePortableReplayAsync(replay, { signal: abort.signal,
        onProgress: (tick, end) => { if (generation === this.loadGeneration) this.loadProgress = end ? tick / end : 1; } });
      if (generation !== this.loadGeneration || abort.signal.aborted) return;
      this.replace(candidate.definition, candidate.runtime, []);
      this.genericSession = candidate;
      this.seed = candidate.configuration.seed ?? 1;
      this.mode = 'seeded';
      this.readOnly = true;
      if (this.nodes.length) this.observe(0);
    } finally { if (generation === this.loadGeneration) this.loading = false; }
  }

  cancelImport() { this.importAbort?.abort(); }

  observe(index: number) {
    this.pause();
    this.hitCursor = -1;
    if (this.readOnly && this.nodes.length) index = Math.max(0, Math.min(index, this.nodes.length - 1));
    if (index >= this.availableObservations.length) return;
    if (index < 0) {
      this.cursor = -1;
      this.historyCheckpoint = undefined;
      this.actionId = undefined;
    } else {
      const node = this.nodes[index]!;
      this.cursor = index;
      this.historyCheckpoint = this.battle.checkpoint(node.checkpoint.id);
      this.actionId = node.checkpoint.action;
    }
    this.explicitCheckpoint = true;
    this.reconcile();
  }

  nextObservation(delta = 1) {
    const index = delta < 0 ? this.previousObservationIndex : this.cursor < 0 ? -1 : this.cursor + delta;
    if (index >= 0) this.observe(index);
  }

  pause() { this.playing = false; clearTimeout(this.timer); }

  play() {
    this.pause();
    if (!this.readOnly || !this.nodes.length) return;
    if (this.cursor < 0 || this.cursor >= this.nodes.length - 1) this.observe(0);
    this.playing = true;
    const session = this.session;
    const advance = () => {
      if (!this.playing || session !== this.session) return;
      this.observe(this.cursor + 1);
      if (this.cursor >= this.nodes.length - 1) return;
      this.playing = true;
      this.timer = setTimeout(advance, 900 / this.speed);
    };
    this.timer = setTimeout(advance, 900 / this.speed);
  }

  dispose() { this.pause(); this.importAbort?.abort(); this.loadGeneration++; this.loading = false; }

  enemies = $derived(formationOccupants(this.snapshot.entities, 'enemy'));
  groups = $derived(party(this.snapshot.entities));
  units = $derived(new Map(this.snapshot.entities.map(e => [e.definition.id, e])));
  inspections = $derived.by(() => {
    const battle = this.battle;
    const point = this.checkpoint?.id;
    const cache = new Map<string, ReturnType<BattleRuntime['inspectEntity']>>();
    const snapshot = this.snapshot;
    return (id: string) => {
      if (!snapshot.entities.some(e => e.definition.id === id)) throw new Error(t('unknown'));
      if (!cache.has(id)) cache.set(id, battle.inspectEntity(id, point));
      return cache.get(id)!;
    };
  });
  ultimates = $derived.by(() => this.checkpoint ? this.snapshot.window?.ultimates ?? []
    : this.live.window?.ultimates ?? this.battle.ultimateOptions());
  targets = $derived(!this.canOperate || this.live.window?.kind !== 'target'
    ? new Set<string>() : new Set(this.live.window.options.map(o => o.id)));
  markers = $derived(duplicateMarkers(this.snapshot.entities));
  liveMarkers = $derived(duplicateMarkers(this.live.entities));

  marker(id: string) {
    return this.markers.get(id);
  }

  actor = $derived((this.view === 'live' ? undefined
    : this.currentNode?.actions.find(row => row.id === this.currentNode?.checkpoint.action)?.context.actor)
    ?? this.snapshot.actionOrder.current?.context.actor ?? this.snapshot.active);
  location = $derived(this.registry?.scenarios.find(s => s.id === this.scenario)?.location);

  constructor(source: BattleDefinition | BattleInspectorScenarios, options: { mode: Mode; seed: number } = { mode: 'seeded', seed: 1 }) {
    this.mode = options.mode;
    this.seed = options.seed;
    if ('createDefinition' in source) {
      this.registry = source;
      this.definition = source.createDefinition(source.initialScenario ?? source.scenarios[0]!.id);
    } else this.definition = source;
    this.battle = new BattleRuntime(this.definition, options);
    this.scenario = this.definition.scenarioKey ?? this.key(this.definition.id);
    this.refresh();
  }

  private key(id: string) {
    return this.registry?.scenarios.find(row => (row.replayId ?? row.id) === id)?.id ?? id;
  }

  private enemyMonsters = $derived(new Map(this.genericSession?.stage.occurrences
    .map(occurrence => [occurrence.occurrenceId, occurrence.monsterId])));

  enemyMonster(occurrence: string | undefined) {
    return occurrence === undefined ? undefined : this.enemyMonsters.get(occurrence);
  }

  portrait(unit: EntityState, figure = false) {
    return portrait(unit, figure, this.enemyMonster(unit.definition.enemyOccurrence));
  }

  name(id: string) {
    const unit = this.units.get(id) ?? (!this.checkpoint && this.live.entities.find(e => e.definition.id === id));
    return unit ? entityName(unit) : id;
  }

  inspect(id: string) {
    if (!this.units.has(id)) return;
    this.selectedId = id;
    this.drawer = true;
  }

  private reconcile() {
    if (!this.selectedId || !this.units.has(this.selectedId)) {
      this.selectedId = this.snapshot.entities.find(e => e.definition.team === 'ally' && e.lifecycle !== 'departed')?.definition.id
        ?? this.snapshot.entities[0]?.definition.id;
      this.drawer = false;
    }
  }

  selectHistory(actionId?: string, checkpointId?: string) {
    if (!actionId && !checkpointId && this.readOnly) return;
    const id = checkpointId ?? (actionId && this.battle.actionHistory().find(row => row.id === actionId)?.checkpoint);
    const checkpoint = id ? this.battle.checkpoint(id) : undefined;
    if (checkpoint && this.revealedTrace !== undefined && checkpoint.trace > this.revealedTrace) return;
    this.pause();
    this.hitCursor = -1;
    this.explicitCheckpoint = checkpointId !== undefined;
    this.historyCheckpoint = checkpoint;
    this.actionId = actionId ?? this.historyCheckpoint?.action;
    this.cursor = this.historyCheckpoint ? this.nodes.findIndex(node => node.checkpoint.id === this.historyCheckpoint?.id) : -1;
    this.reconcile();
  }

  private refresh(present = false) {
    this.live = this.battle.snapshot();
    const previous = this.nodes.length;
    this.projection.collect(this.battle);
    this.nodes = [...this.projection.nodes()];
    if (present && this.genericSession && this.nodes.length - previous > 1) {
      this.settlementCursor = previous;
      this.hitCursor = -1;
    } else if (this.nodes.length > previous) this.hitCursor = -1;
    this.epoch++;
    this.reconcile();
  }

  private replace(definition: BattleDefinition, battle: BattleRuntime, observations: Observation[]) {
    this.pause();
    this.projection = new PlaybackProjection(this.session + 1);
    this.nodes = [];
    this.cursor = -1;
    this.settlementCursor = -1;
    this.hitCursor = -1;
    this.readOnly = false;
    this.battle = battle;
    this.definition = definition;
    this.scenario = definition.scenarioKey ?? this.key(definition.id);
    this.session++;
    if (definition.scenarioKey && !this.registry) this.tab = undefined;
    this.explicitCheckpoint = false;
    this.selectedId = this.historyCheckpoint = this.actionId = undefined;
    this.observations = observations;
    this.drawer = false;
    this.error = '';
    this.refresh();
  }

  restart(id = this.scenario) {
    this.dispose();
    this.loading = false;
    try {
      if (this.seed === undefined || !Number.isSafeInteger(this.seed) || this.seed < 0 || this.seed > 4294967295)
        throw new Error(t('invalidSeed'));
      if (this.genericSession) {
        const candidate = assemble({ ...this.genericSession.configuration, seed: this.seed });
        if (!candidate.ok) throw new Error(candidate.diagnostics.map(item => item.reason).join(' / '));
        this.genericSession = candidate.value;
        this.replace(candidate.value.definition, candidate.value.runtime, []);
        return;
      }
      const definition = id === this.scenario ? this.definition : this.registry?.createDefinition(id) ?? this.definition;
      this.replace(definition, new BattleRuntime(definition, {mode: this.mode, seed: this.seed}), []);
    } catch (error) { this.error = String(error); }
  }

  private replayDefinition(replay: BattleReplay) {
    const definition = this.definition.scenarioKey && this.definition.scenarioKey !== 'wave-one' || this.genericSession
      ? definitionForReplay(replay)
      : this.registry && replay.scenario !== this.definition.id
      ? this.registry.createDefinition(this.key(replay.scenario)) : this.definition;
    if (this.definition.scenarioKey !== 'wave-one' && definition.scenarioKey === 'wave-one')
      throw new Error('此回放属于独立首波研究场景');
    return definition;
  }

  importReplay(replay: BattleReplay, observations: Observation[]) {
    const definition = this.replayDefinition(replay);
    const battle = BattleRuntime.replay(definition, replay);
    this.dispose();
    this.genericSession = undefined;
    this.mode = replay.mode;
    this.seed = replay.seed;
    this.replace(definition, battle, observations);
  }

  async importReplayAsync(replay: BattleReplay, observations: Observation[]) {
    this.importAbort?.abort();
    const abort = new AbortController();
    this.importAbort = abort;
    const generation = ++this.loadGeneration;
    this.loading = true;
    this.loadProgress = 0;
    try {
      const definition = this.replayDefinition(replay);
      const battle = await BattleRuntime.replayAsync(definition, replay, { signal: abort.signal,
        onProgress: (tick, end) => { if (generation === this.loadGeneration) this.loadProgress = end ? tick / end : 1; } });
      if (generation !== this.loadGeneration || abort.signal.aborted) return;
      this.genericSession = undefined;
      this.mode = replay.mode;
      this.seed = replay.seed;
      this.replace(definition, battle, observations);
    } finally { if (generation === this.loadGeneration) this.loading = false; }
  }

  private execute(operation: () => void) {
    if (!this.canOperate) return;
    this.error = '';
    try { operation(); }
    catch (error) { this.error = error instanceof Error ? error.message : String(error); }
    this.refresh(true);
  }

  advance(single = false) {
    if (this.view === 'settlement' && !this.loading) {
      const next = this.settlementCursor + 1;
      // Present the last node together with the live window. No extra navigation step.
      this.settlementCursor = next < this.nodes.length - 1 ? next : -1;
      this.hitCursor = -1;
      this.reconcile();
      return;
    }
    this.execute(() => single ? this.battle.step() : this.battle.advance());
  }

  submit(windowId: string, optionId: string) {
    this.execute(() => {
      this.battle.submit(windowId, optionId);
      if (this.auto) this.battle.advance();
    });
  }

  queue(option: UltimateOption, windowId?: string) {
    this.execute(() => {
      this.battle.queueUltimate(option.actor, option.skill, windowId);
      if (this.auto && windowId && !this.battle.snapshot().window) this.battle.advance();
    });
  }
}
