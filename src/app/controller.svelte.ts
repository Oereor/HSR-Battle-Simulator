/* Immutable per snapshot. The inspection memo is private to its projection, never a reactive input. */
/* eslint-disable svelte/prefer-svelte-reactivity */
import { formationOccupants } from '../battle/formation.js';
import { isLiving } from '../battle/lifecycle.js';
import { definitionForReplay } from '../battle/scene.js';
import { BattleRuntime } from '../battle/runtime.js';
import type { BattleReplay } from '../battle/runtime.js';
import type { BattleCheckpoint, BattleDefinition, BattleSnapshot, EntityState, Mode, UltimateOption } from '../battle/types.js';
import type { Observation } from './research/exchange.js';
import { entityName } from './catalog.js';
import { t } from './messages.js';

export interface BattleInspectorScenarios {
  readonly scenarios: readonly { readonly id: string; readonly replayId?: string; readonly label: string; readonly location?: string }[];
  readonly createDefinition: (scenarioId: string) => BattleDefinition;
  readonly initialScenario?: string;
}

export const tabs = ['history', 'damage', 'trace', 'observations', 'replay'] as const;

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
  readonly registry?: BattleInspectorScenarios;
  definition: BattleDefinition;
  battle: BattleRuntime;
  live: BattleSnapshot = $state.raw()!;
  checkpoint = $state.raw<BattleCheckpoint>();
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
  snapshot = $derived(this.checkpoint?.snapshot ?? this.live);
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
  ultimates = $derived.by(() => this.live.window?.ultimates ?? this.battle.ultimateOptions());
  targets = $derived(this.checkpoint || this.live.window?.kind !== 'target'
    ? new Set<string>() : new Set(this.live.window.options.map(o => o.id)));
  markers = $derived(duplicateMarkers(this.snapshot.entities));
  liveMarkers = $derived(duplicateMarkers(this.live.entities));

  marker(id: string) {
    return this.markers.get(id);
  }

  actor = $derived(this.snapshot.actionOrder.current?.context.actor ?? this.snapshot.active);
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

  name(id: string) {
    const unit = this.units.get(id) ?? this.live.entities.find(e => e.definition.id === id);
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
    const id = checkpointId ?? (actionId && this.battle.actionHistory().find(row => row.id === actionId)?.checkpoint);
    this.explicitCheckpoint = checkpointId !== undefined;
    this.checkpoint = id ? this.battle.checkpoint(id) : undefined;
    this.actionId = actionId ?? this.checkpoint?.action;
    this.reconcile();
  }

  private refresh() {
    this.live = this.battle.snapshot();
    this.epoch++;
    if (this.actionId && !this.checkpoint) this.selectHistory(this.actionId);
    this.reconcile();
  }

  private replace(definition: BattleDefinition, battle: BattleRuntime, observations: Observation[]) {
    this.battle = battle;
    this.definition = definition;
    this.scenario = definition.scenarioKey ?? this.key(definition.id);
    this.session++;
    if (definition.scenarioKey && !this.registry) this.tab = undefined;
    this.explicitCheckpoint = false;
    this.selectedId = this.checkpoint = this.actionId = undefined;
    this.observations = observations;
    this.drawer = false;
    this.error = '';
    this.refresh();
  }

  restart(id = this.scenario) {
    try {
      if (this.seed === undefined || !Number.isSafeInteger(this.seed) || this.seed < 0 || this.seed > 4294967295)
        throw new Error(t('invalidSeed'));
      const definition = id === this.scenario ? this.definition : this.registry?.createDefinition(id) ?? this.definition;
      this.replace(definition, new BattleRuntime(definition, {mode: this.mode, seed: this.seed}), []);
    } catch (error) { this.error = String(error); }
  }

  importReplay(replay: BattleReplay, observations: Observation[]) {
    const definition = this.definition.scenarioKey && this.definition.scenarioKey !== 'wave-one'
      ? definitionForReplay(replay)
      : this.registry && replay.scenario !== this.definition.id
      ? this.registry.createDefinition(this.key(replay.scenario)) : this.definition;
    if (this.definition.scenarioKey !== 'wave-one' && definition.scenarioKey === 'wave-one')
      throw new Error('此回放属于独立首波研究场景');
    const battle = BattleRuntime.replay(definition, replay);
    this.mode = replay.mode;
    this.seed = replay.seed;
    this.replace(definition, battle, observations);
  }

  private execute(operation: () => void) {
    if (this.checkpoint) return;
    this.error = '';
    try { operation(); }
    catch (error) { this.error = error instanceof Error ? error.message : String(error); }
    this.refresh();
  }

  advance(single = false) {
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
