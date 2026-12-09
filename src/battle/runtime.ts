import { criticalChance, resolveHit } from './hit.js';
import { alive, BattleState, bounded, entityAt, fullAG, putEntity, removeModifier } from './state.js';
import type { Publish, State } from './state.js';
import type {
  Attack, BattleDefinition, BattleSnapshot, BattleStatus, DamageTrace, Effect, EntityProfile, Fact, InputWindow,
  Listener, Mode, Option, Skill, Step, TraceEntry,
} from './types.js';

interface Intent { readonly actor: string; readonly skill: Skill; readonly target?: string }
type Instruction = Step
  | { readonly kind: 'selectSkill'; readonly actor: string; readonly natural?: boolean }
  | { readonly kind: 'prepareSkill'; readonly actor: string; readonly skill: Skill }
  | { readonly kind: 'startSkill' | 'finishSkill'; readonly intent: Intent };

interface AbilityFrame {
  readonly kind: 'ability';
  readonly id: string;
  readonly label: string;
  readonly steps: readonly Instruction[];
  position: number;
}

interface AttackFrame {
  readonly kind: 'attack';
  readonly id: string;
  readonly label: string;
  readonly attack: Attack;
  readonly targets: Set<string>;
  position: number;
  targetIndex: number;
}

type Frame = AbilityFrame | AttackFrame;
type Selection = (id: string) => void;
type ReplayInput =
  | { readonly tick: number; readonly kind: 'choice'; readonly window: string; readonly selected: string }
  | { readonly tick: number; readonly kind: 'ultimate'; readonly actor: string; readonly skill: string };

export interface BattleOptions {
  readonly mode?: Mode;
  readonly seed?: number;
  readonly budget?: number;
}

export interface BattleReplay {
  readonly schema: 1;
  readonly scenario: string;
  readonly version: string;
  readonly mode: Mode;
  readonly seed: number;
  readonly budget: number;
  readonly end: number;
  readonly endTrace: number;
  readonly endStatus: BattleStatus;
  readonly inputs: readonly ReplayInput[];
}

interface Subscription {
  readonly listener: Listener;
  readonly active: () => boolean;
}

interface Dispatch {
  readonly fact: Fact;
  readonly candidates: readonly Subscription[];
  position: number;
}

const priorities = { followUp: 0, ultimate: 1, extra: 1 } as const;
const binary: readonly Option[] = [{ id: 'yes', label: '发生' }, { id: 'no', label: '未发生' }];

export class BattleRuntime {
  private readonly store: BattleState;
  private readonly profiles = new Map<string, EntityProfile>();
  private readonly listeners = new Map<string, readonly Listener[]>();
  private readonly events: Fact[] = [];
  private readonly frames: Frame[] = [];
  private readonly trace: TraceEntry[] = [];
  private readonly inputs: ReplayInput[] = [];
  private readonly mode: Mode;
  private readonly seed: number;
  private readonly budget: number;
  private randomState: number;
  private dispatch: Dispatch | undefined;
  private pending: { readonly window: InputWindow; readonly select: Selection } | undefined;
  private safePoint = false;
  private blockedTurn = false;
  private id = 0;
  private tick = 0;
  private status: BattleStatus = 'running';
  private diagnostic: string | undefined;
  private divergence: TraceEntry | undefined;

  constructor(private readonly definition: BattleDefinition, options: BattleOptions = {}) {
    this.mode = options.mode ?? 'seeded';
    this.seed = options.seed ?? 1;
    this.budget = options.budget ?? 100_000;
    if (!Number.isSafeInteger(this.seed) || this.seed < 0 || this.seed > 0xffffffff ||
      !Number.isSafeInteger(this.budget) || this.budget < 1 ||
      (this.mode !== 'seeded' && this.mode !== 'observed')) throw new Error('Invalid battle execution options');
    this.randomState = this.seed;
    for (const profile of definition.profiles) {
      if (this.profiles.has(profile.id)) throw new Error(`Duplicate profile ${profile.id}`);
      this.profiles.set(profile.id, profile);
    }
    for (const entity of definition.entities) this.profile(entity.profile);
    this.store = new BattleState(definition);
    this.push('进战', definition.opening);
    this.commit('battle', (draft, publish) => {
      publish({ kind: 'battleStarted' });
      for (const { definition: entity } of draft.entities.values()) publish({ kind: 'entitySpawned', target: entity.id });
    });
  }

  snapshot(): BattleSnapshot {
    const { revision, av, cycle, entities, modifiers, points, pointLimit, active, requests } = this.store.view();
    return structuredClone({
      revision, av, cycle, entities, points, pointLimit, requests, ...(active === undefined ? {} : { active }),
      status: this.status, queue: this.queue(),
      frames: this.frames.map(({ id, label, position }) => ({ id, label, position })),
      modifiers: modifiers.map((modifier) => {
        const visible = { ...modifier };
        delete visible.resolved;
        delete visible.live;
        delete visible.listeners;
        delete visible.onRemove;
        return visible;
      }),
      ...(this.pending ? { window: this.pending.window } : {}),
      ...(this.divergence ? { divergence: this.divergence } : {}),
      ...(this.diagnostic ? { diagnostic: this.diagnostic } : {}),
    });
  }

  inspect(entity: string) {
    const { definition } = entityAt(this.store.current(), entity);
    return structuredClone(Object.keys(definition.stats).map((key) => {
      const stat = key as keyof typeof definition.stats;
      const view = this.store.view();
      return {
        effective: view.explain({ entity, stat, view: 'effective' }),
        ...(definition.stats[stat]?.white === undefined ? {} : { white: view.stat(entity, stat, 'white') }),
        ...(definition.stats[stat]?.mode === 'split' ? {
          convertible: view.stat(entity, stat, 'convertible'), converted: view.stat(entity, stat, 'converted'),
        } : {}),
      };
    }));
  }

  history(): readonly TraceEntry[] {
    return structuredClone(this.trace);
  }

  ultimateOptions(): readonly { readonly actor: string; readonly skill: string; readonly label: string }[] {
    if (this.status !== 'running' && this.status !== 'waiting') return [];
    return this.store.view().entities.flatMap((entity) => {
      const { id: actor, team, profile } = entity.definition;
      if (team !== 'ally' || this.inactive(actor) ||
        this.store.current().requests.some(({ request }) => request.kind === 'ultimate' && request.actor === actor)) return [];
      return this.profile(profile).skills.filter((skill) => skill.category === 'ultimate' && this.legal(actor, skill))
        .map(({ id: skill, name }) => ({ actor, skill, label: `${entity.definition.name} · ${name}` }));
    });
  }

  queueUltimate(actor: string, skill: string): void {
    const option = this.ultimateOptions().find((entry) => entry.actor === actor && entry.skill === skill);
    if (!option) throw new Error('当前不能排入该终结技');
    this.apply('ultimateIntent', [{ kind: 'enqueue', request: { kind: 'ultimate', actor, skill, label: option.label } }]);
    this.inputs.push({ tick: this.tick, kind: 'ultimate', actor, skill });
    const pending = this.pending?.window;
    if (pending?.kind === 'skill' && pending.actor) {
      this.pending = undefined;
      this.status = 'running';
      this.push('恢复技能选择', [{ kind: 'selectSkill', actor: pending.actor }]);
      this.safePoint = true;
    }
  }

  submit(window: string, selected: string): void {
    const pending = this.pending;
    if (!pending || pending.window.id !== window || !pending.window.options.some(({ id }) => id === selected)) {
      throw new Error('输入窗口已过期，或选项当前不合法');
    }
    this.pending = undefined;
    this.status = 'running';
    this.inputs.push({ tick: this.tick, kind: 'choice', window, selected });
    this.record('choice', pending.window.label, window, { selected });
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

  advance(): BattleSnapshot {
    while (this.status === 'running') this.advanceOne();
    return this.snapshot();
  }

  exportReplay(): BattleReplay {
    return structuredClone({
      schema: 1, scenario: this.definition.id, version: this.definition.version, mode: this.mode, seed: this.seed,
      budget: this.budget, end: this.tick, endTrace: this.trace.length, endStatus: this.status, inputs: this.inputs,
    });
  }

  static replay(definition: BattleDefinition, replay: BattleReplay): BattleRuntime {
    if (replay.schema !== 1 || replay.scenario !== definition.id || replay.version !== definition.version ||
      !Number.isSafeInteger(replay.end) || replay.end < 0 || replay.end > replay.budget + 1 || !Array.isArray(replay.inputs)) {
      throw new Error('回放场景、版本或执行范围不匹配');
    }
    const battle = new BattleRuntime(definition, replay);
    const reach = (tick: number) => {
      if (!Number.isSafeInteger(tick) || tick < battle.tick || tick > replay.end) throw new Error('回放输入错位');
      while (battle.tick < tick && battle.status === 'running') battle.advanceOne();
      if (battle.tick !== tick) throw new Error(`回放缺少窗口 ${battle.pending?.window.id ?? '输入'} 的选择`);
    };
    for (const input of replay.inputs) {
      reach(input.tick);
      if (input.kind === 'choice') battle.submit(input.window, input.selected);
      else if (input.kind === 'ultimate') battle.queueUltimate(input.actor, input.skill);
      else throw new Error('回放含未知输入');
    }
    reach(replay.end);
    if (battle.status !== replay.endStatus || battle.trace.length !== replay.endTrace) throw new Error('回放结束检查点不匹配');
    return battle;
  }

  private profile(id: string): EntityProfile {
    const profile = this.profiles.get(id);
    if (!profile) throw new Error(`缺少实体 Profile ${id}`);
    return profile;
  }

  private record(kind: string, label: string, cause: string, detail?: unknown): TraceEntry {
    const { av, revision } = this.store.view();
    const entry = { sequence: this.trace.length + 1, av, revision, cause, kind, label, ...(detail === undefined ? {} : { detail }) };
    this.trace.push(entry);
    return entry;
  }

  private publish(facts: readonly Fact[]): void {
    for (const fact of facts) {
      const { modifier, ...fields } = fact;
      this.record('event', fact.kind, fact.cause, { ...fields, ...(modifier ? { modifier: modifier.id } : {}) });
      this.events.push(fact);
    }
  }

  private commit(cause: string, operation: (draft: State, publish: Publish) => void): void {
    this.publish(this.store.commit(cause, operation));
  }

  private apply(cause: string, effects: readonly Effect[]): void {
    if (effects.length === 0) return;
    for (const effect of effects) if (effect.kind === 'spawn') this.profile(effect.entity.profile);
    this.publish(this.store.effects(cause, effects));
    this.record('commit', effects.map(({ kind }) => kind).join(', '), cause, this.effectDetails(effects));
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
    this.diagnostic = error instanceof Error ? error.message : String(error);
    this.record('blocked', this.diagnostic, this.dispatch?.fact.id ?? this.frames.at(-1)?.id ?? 'battle');
  }

  private push(label: string, steps: readonly Instruction[]): void {
    this.frames.push({ kind: 'ability', id: `frame:${++this.id}`, label, steps, position: 0 });
  }

  private open(kind: InputWindow['kind'], label: string, options: readonly Option[], select: Selection, actor?: string) {
    if (options.length === 0 || new Set(options.map(({ id }) => id)).size !== options.length) {
      throw new Error(`没有有效且唯一的输入选项：${label}`);
    }
    const window = { id: `window:${++this.id}`, kind, label, options, ...(actor === undefined ? {} : { actor }) };
    this.pending = { window, select };
    this.status = 'waiting';
    this.record('window', label, window.id, window);
  }

  private random(label: string, options: readonly Option[], select: Selection, probability?: number): void {
    const id = `decision:${++this.id}`;
    if (options.length === 0) throw new Error(`没有合法随机结果：${label}`);
    if (options.length === 1) {
      const selected = options[0]!.id;
      this.record('decision', label, id, { selected, options, probability });
      select(selected);
      return;
    }
    if (this.mode === 'observed') {
      this.open('decision', label, options, (selected) => {
        this.record('decision', label, id, { selected, options, probability });
        select(selected);
      });
      return;
    }
    this.randomState = (Math.imul(this.randomState, 1664525) + 1013904223) >>> 0;
    const roll = this.randomState / 0x100000000;
    const selected = probability === undefined ? options[Math.floor(roll * options.length)]!.id : roll < probability ? 'yes' : 'no';
    this.record('decision', label, id, { selected, options, probability, roll });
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
    for (const { definition, hp } of view.entities) {
      if (hp <= 0 && fact.target !== definition.id) continue;
      const registered = this.listeners.get(definition.id) ?? this.profile(definition.profile).listeners?.(definition.id) ?? [];
      this.listeners.set(definition.id, registered);
      for (const listener of registered) if (listener.kind === fact.kind) candidates.push({
        listener, active: () => alive(this.store.current(), definition.id) || fact.kind === 'entityDied' && fact.target === definition.id,
      });
    }
    for (const modifier of view.modifiers) {
      for (const listener of modifier.listeners ?? []) if (listener.kind === fact.kind) candidates.push({
        listener, active: () => this.store.current().modifiers.has(modifier.id),
      });
    }
    if (fact.kind === 'modifierRemoved' && fact.modifier?.onRemove) candidates.push({
      listener: { kind: fact.kind, run: fact.modifier.onRemove }, active: () => true,
    });
    return candidates.toSorted((a, b) => (b.listener.priority ?? 0) - (a.listener.priority ?? 0));
  }

  private notify(): boolean {
    if (!this.dispatch) {
      const fact = this.events.shift();
      if (!fact) return false;
      this.dispatch = { fact, candidates: this.subscribers(fact), position: 0 };
    }
    const { fact, candidates } = this.dispatch;
    const candidate = candidates[this.dispatch.position++];
    if (!candidate) this.dispatch = undefined;
    else if (candidate.active()) this.apply(fact.id, candidate.listener.run(fact, this.store.view()));
    return true;
  }

  private inactive(actor: string): boolean {
    const state = this.store.current();
    return !alive(state, actor) || [...state.modifiers.values()].some((m) => m.holder === actor && m.blocksAction);
  }

  private legal(actor: string, skill: Skill): boolean {
    if (this.inactive(actor)) return false;
    const entity = entityAt(this.store.current(), actor);
    if (skill.energyCost !== undefined && entity.energy < skill.energyCost) return false;
    return (skill.legal?.(this.store.view(), actor) ?? true) &&
      (skill.targets === undefined || skill.targets(this.store.view(), actor).length > 0);
  }

  private prepare(actor: string, skill: Skill): void {
    if (!this.legal(actor, skill)) throw new Error(`技能已失去执行资格：${actor} / ${skill.id}`);
    const accept = (target?: string) => {
      const intent = { actor, skill, ...(target === undefined ? {} : { target }) };
      this.push(skill.name, [{ kind: 'startSkill', intent }]);
    };
    const targets = skill.targets?.(this.store.view(), actor);
    if (targets) this.open('target', skill.name, targets, accept, actor);
    else accept();
  }

  private selection(actor: string): void {
    if (this.inactive(actor)) return;
    const entity = entityAt(this.store.current(), actor);
    const available = this.profile(entity.definition.profile).skills
      .filter((skill) => (skill.category === 'basic' || skill.category === 'skill') && this.legal(actor, skill));
    const select = (id: string) => this.push('准备技能', [{ kind: 'prepareSkill', actor, skill: available.find((skill) => skill.id === id)! }]);
    this.open(entity.definition.team === 'enemy' ? 'enemy' : 'skill', `${entity.definition.name} · 选择技能`,
      available.map(({ id, name }) => ({ id, label: name })), select, actor);
  }

  private runInstruction(instruction: Instruction, cause: string): void {
    switch (instruction.kind) {
      case 'selectSkill':
        if (!instruction.natural || !this.blockedTurn) this.selection(instruction.actor);
        return;
      case 'prepareSkill':
        this.prepare(instruction.actor, instruction.skill);
        return;
      case 'startSkill': {
        const { actor, skill, target } = instruction.intent;
        if (!this.legal(actor, skill) || target !== undefined && !skill.targets?.(this.store.view(), actor).some(({ id }) => id === target)) {
          throw new Error(`技能或目标不再合法：${skill.name}`);
        }
        if (skill.energyCost !== undefined) this.apply(cause, [{ kind: 'energy', entity: actor, amount: -skill.energyCost }]);
        this.commit(cause, (_draft, publish) => publish({
          kind: 'skillStarted', actor, category: skill.category, skill: skill.id, ...(target === undefined ? {} : { target }),
        }));
        this.push(skill.name, [
          { kind: 'compute', run: (view) => skill.plan(view, actor, target) }, { kind: 'finishSkill', intent: instruction.intent },
        ]);
        return;
      }
      case 'finishSkill': {
        const { actor, skill, target } = instruction.intent;
        this.commit(cause, (_draft, publish) => publish({
          kind: 'skillEnded', actor, category: skill.category, skill: skill.id, ...(target === undefined ? {} : { target }),
        }));
        this.safePoint = true;
        return;
      }
      case 'compute': {
        const steps = instruction.run(this.store.view());
        if (steps.length > 0) this.push('规则', steps);
        return;
      }
      case 'call':
        this.push(instruction.label, instruction.steps);
        return;
      case 'batch':
        this.apply(cause, instruction.effects);
        return;
      case 'choose': {
        const options = instruction.options(this.store.view());
        const select = (id: string) => this.push(instruction.label, instruction.select(id, this.store.view()));
        if (instruction.input === 'random') this.random(instruction.label, options, select);
        else this.open('target', instruction.label, options, select);
        return;
      }
      case 'chance':
        this.chance(instruction.label, instruction.probability(this.store.view()), (did) => {
          const procedure = did ? instruction.success : instruction.failure;
          if (procedure) this.push(instruction.label, procedure(this.store.view()));
        });
        return;
      case 'attack':
        if (alive(this.store.current(), instruction.attack.actor) || instruction.attack.allowDefeatedSource) this.frames.push({
          kind: 'attack', id: `attack:${++this.id}`, label: instruction.attack.label, attack: instruction.attack,
          position: 0, targetIndex: 0, targets: new Set(),
        });
        return;
      default:
        this.apply(cause, [instruction]);
    }
  }

  private hit(frame: AttackFrame): void {
    const hit = frame.attack.hits[frame.position];
    if (!hit) {
      this.frames.pop();
      if (frame.attack.damageKind !== 'additional' && frame.attack.damageKind !== 'dot') {
        this.commit(frame.id, (_draft, publish) => publish({
          kind: 'attackEnded', actor: frame.attack.actor, category: frame.attack.category, targets: [...frame.targets],
          ...(frame.attack.followUpTarget === undefined ? {} : { target: frame.attack.followUpTarget }),
        }));
        this.safePoint = true;
      }
      return;
    }
    const target = hit.targets[frame.targetIndex++];
    if (target === undefined) {
      frame.position++;
      frame.targetIndex = 0;
      return;
    }
    if (!alive(this.store.current(), target)) return;
    const number = frame.position + 1;
    const chance = criticalChance(this.store, frame.attack.actor, hit);
    this.chance(`${frame.label} · 第 ${number} 段 · ${target} · 暴击`, chance, (critical) => {
      const { detail, facts, broke } = resolveHit(this.store, this.profiles, frame.attack, hit, target, frame.id, number, critical);
      frame.targets.add(target);
      this.publish(facts);
      this.record('damage', frame.label, frame.id, detail satisfies DamageTrace);
      if (broke && this.definition.simplifiedBreak) {
        const entry = this.record('simplifiedBreak', '简化击破：省略击破伤害、推条及附带状态', frame.id, { target });
        this.divergence ??= entry;
      }
      const after = hit.after;
      if (after) this.push('命中后', [{ kind: 'compute', run: (view) => after(view, target) }]);
    });
  }

  private request(): boolean {
    const next = this.store.current().requests.toSorted((a, b) => priorities[a.kind] - priorities[b.kind])[0];
    if (!next) return false;
    this.commit(next.id, (draft) => {
      const index = draft.requests.findIndex(({ id }) => id === next.id);
      draft.requests.splice(index, 1);
    });
    const { request } = next;
    const skill = request.skill === undefined ? undefined :
      this.profile(entityAt(this.store.current(), next.actor).definition.profile).skills.find(({ id }) => id === request.skill);
    if (!request.triggered && this.inactive(next.actor) || request.skill !== undefined && (!skill || !this.legal(next.actor, skill))) {
      this.record('requestCancelled', next.label, next.id, { source: next.cause });
      return true;
    }
    this.safePoint = false;
    this.record('requestStarted', next.label, next.id, { source: next.cause, kind: next.kind });
    this.push(next.label, request.steps ?? (skill ? [{ kind: 'prepareSkill', actor: next.actor, skill }] : [
      { kind: 'selectSkill', actor: next.actor },
    ]));
    return true;
  }

  private queue() {
    const view = this.store.view();
    return view.entities.filter(({ hp, definition }) => hp > 0 && definition.natural !== false && definition.id !== view.active)
      .map(({ ag, definition }) => ({ entity: definition.id, remainingAV: ag / view.stat(definition.id, 'spd') }))
      .toSorted((a, b) => a.remainingAV - b.remainingAV);
  }

  private timeline(): void {
    const state = this.store.current();
    const active = state.active;
    if (active) {
      this.commit('naturalTurnEnd', (draft, publish) => {
        const { turns } = entityAt(draft, active);
        delete draft.active;
        for (const modifier of draft.modifiers.values()) {
          const life = modifier.lifetime;
          if (life?.entity !== active || (life.firstTurn ?? 0) > turns) continue;
          if (life.turns === 1) removeModifier(draft, modifier.id, 'expired', publish);
          else {
            const updated = { ...modifier, lifetime: { ...life, turns: life.turns - 1 } };
            draft.modifiers.set(modifier.id, updated);
            publish({ kind: 'modifierChanged', target: updated.holder, modifier: updated, reason: 'turnElapsed' });
          }
        }
        publish({ kind: 'turnEnded', actor: active });
      });
      this.record('turnEnded', active, 'naturalTurnEnd');
      return;
    }
    const queue = this.queue();
    const next = queue[0];
    if (!next) throw new Error('没有可调度的自然行动');
    const view = this.store.view();
    const cycleAt = 150 + view.cycle * 100;
    const remainingCycleAV = Math.max(0, cycleAt - view.av);
    const cycleNext = remainingCycleAV < next.remainingAV;
    const delta = cycleNext ? remainingCycleAV : next.remainingAV;
    const move = (draft: State) => {
      for (const entity of draft.entities.values()) {
        if (entity.hp <= 0 || entity.definition.natural === false) continue;
        const ag = Math.max(0, entity.ag - delta * view.stat(entity.definition.id, 'spd'));
        putEntity(draft, { ...entity, ag });
      }
      draft.av += delta;
    };
    if (cycleNext) {
      this.commit('cycle', (draft) => { move(draft); draft.cycle++; });
      this.record('cycle', `第 ${view.cycle + 1} 轮`, 'cycle');
      return;
    }
    const start = (actor: string) => {
      this.blockedTurn = this.inactive(actor);
      this.commit('naturalTurnStart', (draft, publish) => {
        move(draft);
        const entity = entityAt(draft, actor);
        const toughness = entity.toughness === 0 ? entity.definition.toughness ?? 0 : entity.toughness;
        putEntity(draft, { ...entity, ag: fullAG, turns: entity.turns + 1, toughness });
        draft.active = actor;
        publish({ kind: 'turnStarted', actor });
      });
      this.record('turnStarted', actor, 'naturalTurnStart', { delta });
      this.push('自然行动', [{ kind: 'selectSkill', actor, natural: true }]);
      this.safePoint = true;
    };
    const tied = queue.filter(({ remainingAV }) => remainingAV === next.remainingAV);
    if (tied.length === 1) start(next.entity);
    else this.open('decision', '同 AV 行动顺序', tied.map(({ entity }) => ({ id: entity, label: entity })), start);
  }

  private advanceOne(): void {
    if (this.status !== 'running') return;
    try {
      if (++this.tick > this.budget) throw new Error(`超出战斗执行预算 ${this.budget}`);
      if (this.notify()) return;
      const frame = this.frames.at(-1);
      if ((this.safePoint || !frame) && !this.frames.some((entry) => entry.kind === 'attack') && this.request()) return;
      this.safePoint = false;
      if (frame?.kind === 'attack') this.hit(frame);
      else if (frame) {
        const instruction = frame.steps[frame.position++];
        if (instruction) this.runInstruction(instruction, frame.id);
        else this.frames.pop();
      } else {
        const aliveTeams = new Set(this.store.view().entities.filter(({ hp }) => hp > 0).map(({ definition }) => definition.team));
        if (!aliveTeams.has('enemy')) this.status = 'waveCleared';
        else if (!aliveTeams.has('ally')) this.status = 'defeat';
        else this.timeline();
        if (this.status === 'waveCleared' || this.status === 'defeat') this.record(this.status, this.status, 'battle');
      }
    } catch (error) {
      this.stop(error);
    }
  }
}
