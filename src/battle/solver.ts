import { assemble, battleOpeningCapabilities, type BattleConfiguration, type BattleSession } from './assemble.js';
import type { NodeResult } from './node-objective.js';
import { formatOperationAxis } from './operation-axis.js';
import { validateOpening, type BattleInitiation, type OpeningConfiguration, type OpeningMember, type TechniqueUse } from './opening.js';
import { exportPortableReplay, type PortableReplay } from './portable-replay.js';
import { inputFingerprint } from './replay-identity.js';
import { BattleRuntime, type BattleReplay } from './runtime.js';
import { advanceSolver, applySolverAction, type SolverAction } from './solver-driver.js';

type Decision = Extract<ReturnType<typeof advanceSolver>, { kind: 'decision' }>;
type Progress = ReturnType<BattleRuntime['searchProgress']>;
type Sample = 'boundaries' | 'every-step' | 'windows';

interface SolverMove {
  readonly context: Decision['context'];
  readonly action: SolverAction;
}

export interface SolverBudget {
  readonly ms?: number;
  readonly nodes?: number;
  readonly branches?: number;
  readonly depth?: number;
  readonly frontier?: number;
  readonly prefixBytes?: number;
  readonly rolloutCount?: number;
}

export interface SolverOptions {
  /** An upper bound on the formal zero-based cycle counter in a fully won node. */
  readonly targetCycle?: number;
  readonly searchOpening?: boolean;
  readonly searchSeed?: number;
  readonly strategy?: 'hybrid' | 'rollout' | 'frontier';
  readonly sample?: Sample;
  readonly budget?: SolverBudget;
  readonly seedPrefixes?: readonly SolverPrefix[];
}

export interface SolverPrefix {
  readonly version: 1;
  readonly identity: string;
  readonly opening: OpeningConfiguration;
  readonly replay: BattleReplay;
  readonly moves: readonly SolverMove[];
  readonly alternative: SolverMove;
  readonly score: number;
  readonly bucket?: string;
  readonly guide?: readonly SolverMove[];
}

export interface SolverProgress {
  readonly elapsedMs: number;
  readonly nodes: number;
  readonly branches: number;
  readonly depth: number;
  readonly bestWave: number;
  readonly bestCycle: number;
  readonly phase: 'rollout' | 'frontier' | 'verification' | 'finished';
  readonly pruned: number;
  readonly unsupported: number;
  readonly frontier: number;
  readonly prefixBytes: number;
  readonly bestScore: number;
  readonly stopReason?: string;
}

export type SolverStatus = 'solved' | 'ordinary-win' | 'budget' | 'cancelled' | 'no-solution-found'
  | 'unsupported' | 'execution-failed' | 'verification-failed';

export interface SolverResult {
  readonly status: SolverStatus;
  readonly progress: SolverProgress;
  readonly best?: SolverVictory;
  readonly prefixes: readonly SolverPrefix[];
  readonly diagnostic?: string;
}

export interface SolverHooks {
  readonly cancelled?: () => boolean;
  readonly onProgress?: (progress: SolverProgress) => void;
  readonly onCandidate?: (result: SolverResult) => void;
  readonly onCheckpoint?: (prefixes: readonly SolverPrefix[]) => void;
}

export interface SolverVictory {
  readonly replay: PortableReplay;
  readonly axis: string;
  readonly result: Extract<NodeResult, { status: 'won' }>;
  readonly route: readonly SolverMove[];
  readonly sample: Sample;
  readonly waveActionValues: readonly number[];
  readonly playerInputs: number;
}

export interface SolverStability {
  readonly seed: number;
  readonly result?: NodeResult;
  readonly divergence?: { readonly index: number; readonly expected?: string; readonly actual: string };
}

const defaults = { ms: 30_000, nodes: 20_000, branches: 20_000, depth: 512, frontier: 24,
  prefixBytes: 8 * 1024 * 1024, rolloutCount: 8 };
const encoder = new TextEncoder();

function budgetOf(raw?: SolverBudget): Required<SolverBudget> {
  const budget = { ...defaults, ...raw };
  for (const [name, value] of Object.entries(budget)) {
    if (!Number.isSafeInteger(value) || value < (name === 'rolloutCount' ? 0 : 1))
      throw new Error('无效搜索预算 ' + name);
  }
  return budget;
}

function strategyRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function planOpening(team: readonly OpeningMember[], random: () => number, openingIndex: number): OpeningConfiguration {
  const initiations: BattleInitiation[] = [{ kind: 'entry' }];
  for (const { actor, rules } of team) {
    if (rules?.fieldAttack) initiations.push({ kind: 'attack', actor });
    if (rules?.initiates) initiations.push({ kind: 'technique', actor });
  }
  const initiation = initiations[openingIndex % initiations.length]!;
  const eligible = team.filter(({ actor, rules }) => rules && !rules.initiates
    && (!rules.requiresAttack || (initiation.kind === 'attack' && actor === initiation.actor)));
  const ordered = eligible.map(member => ({ member, order: random() })).sort((a, b) => a.order - b.order);
  const groups = new Set<string>();
  const techniques: TechniqueUse[] = [];
  const favorComplete = openingIndex < initiations.length * 2;
  for (const { member: { actor, rules, targets } } of ordered) {
    if (!rules || (rules.exclusiveGroup && groups.has(rules.exclusiveGroup)) || (!favorComplete && random() < 0.28)) continue;
    if (rules.exclusiveGroup) groups.add(rules.exclusiveGroup);
    const target = targets[Math.floor(random() * targets.length)];
    techniques.push({ actor, ...(target !== undefined ? { target } : {}) });
  }
  if (initiation.kind === 'technique') {
    const member = team.find(({ actor }) => actor === initiation.actor)!;
    const target = member.targets[Math.floor(random() * member.targets.length)];
    const exclusiveGroup = member.rules?.exclusiveGroup;
    const compatible = exclusiveGroup
      ? techniques.filter(({ actor }) => team.find(member => member.actor === actor)?.rules?.exclusiveGroup !== exclusiveGroup)
      : techniques;
    return validateOpening(team, { techniques: [...compatible,
      { actor: initiation.actor, ...(target !== undefined ? { target } : {}) }], initiation });
  }
  return validateOpening(team, { techniques, initiation });
}

function strength(progress: Progress): number {
  let hp = 0;
  let phases = 0;
  let energy = 0;
  let allies = 0;
  let resources = 0;
  for (const unit of progress.units) {
    if (unit.team === 'enemy' && !unit.hpOwner && unit.lifecycle !== 'departed') {
      hp += unit.hp + (unit.lifecycle === 'limbo' || unit.lifecycle === 'depleted' ? unit.maxHp * 0.25 : 0);
      phases += Math.max(0, (unit.phase ?? 1) - 1);
    } else if (unit.team === 'ally' && !unit.battleEvent && unit.lifecycle === 'alive') {
      if (!unit.summoner) allies++;
      energy += Math.min(unit.energy / 100, 3);
      resources += Math.min(6, Object.values(unit.counters).reduce((total, value) =>
        total + Math.log1p(Math.max(0, value)), 0));
    }
  }
  return progress.wave * 1_000 - progress.cycle * 80 + phases * 38
    - 28 * Math.log1p(hp / 50_000) + allies * 7 + energy + resources * 0.35 + progress.points * 1.1
    + Math.max(0, progress.cycleRemainingAV) * 0.04 - progress.av * 0.018;
}

function rank(session: BattleSession, decision: Decision, random: () => number, policy: number) {
  const { context, actions, progress } = decision;
  const actor = progress.units.find(unit => unit.id === context.actor);
  const skills = session.definition.profiles.find(profile => profile.id === actor?.profile)?.skills;
  const noisy = policy >= 3;
  return actions.map(action => {
    let weight = 0;
    if (action.kind === 'ultimate') {
      weight = 2.6;
      if (policy % 5 === 1 && context.kind !== 'postAction') weight -= 3.0;
      if (policy % 5 === 2 && progress.cycleRemainingAV > 95) weight -= 2.2;
      if (policy % 5 === 4 && context.kind === 'no-window') weight -= 2.8;
      // Once the natural skill has been selected, its own target should normally settle.
      if (context.kind === 'target') weight -= 1.3;
    }
    if (action.kind === 'choose') {
      const option = skills?.find(skill => skill.id === action.selected);
      if (option?.category === 'skill') weight += policy % 3 === 2 && progress.points <= 1 ? 0.25 : 1.6;
      if (action.selected === 'continue') weight += policy % 3 === 2 ? 0.3 : 1.2;
      const target = progress.units.find(unit => unit.id === action.selected);
      if (target?.team === 'enemy') {
        const fraction = target.hp / Math.max(1, target.maxHp);
        weight += policy % 3 === 1 ? fraction * 0.6 : (1 - fraction) * 0.65;
      } else if (target?.team === 'ally') {
        weight += policy % 3 === 2 ? (1 - target.hp / Math.max(1, target.maxHp)) * 0.8
          : Math.min(target.energy, 200) * 0.002;
        if (actor?.id === target.id) weight -= 0.15;
      }
    }
    return { action, score: weight + random() * (noisy ? 2.9 : 0.5) };
  }).sort((a, b) => b.score - a.score);
}

function timing(context: Decision['context']) {
  return [context.wave, context.kind, context.origin, context.actor, context.skill,
    context.actionKind, context.position, context.hit, context.label];
}

function signature({ context, action }: SolverMove): string {
  const base = timing(context);
  if (action.kind === 'ultimate') return JSON.stringify([...base, 'ultimate', action.actor, action.skill]);
  if (action.kind === 'advance') return JSON.stringify([...base, 'advance']);
  return JSON.stringify([...base, action.kind, action.selected]);
}

function semanticUnit(progress: Progress, id?: string): string | undefined {
  const unit = progress.units.find(unit => unit.id === id);
  if (unit?.enemyOccurrence) return JSON.stringify([unit.team, unit.enemyOccurrence, unit.slot, unit.summonGeneration]);
  if (unit?.summoner) return JSON.stringify([unit.team, unit.summoner, unit.profile, unit.slot, unit.summonGeneration]);
  return id;
}

function semanticTiming({ context, progress }: Decision) {
  return JSON.stringify(timing({ ...context, actor: semanticUnit(progress, context.actor) }));
}

function semanticAction({ progress }: Decision, action: SolverAction) {
  if (action.kind === 'ultimate') return JSON.stringify([action.kind, semanticUnit(progress, action.actor), action.skill]);
  if (action.kind === 'choose') return JSON.stringify([action.kind, semanticUnit(progress, action.selected)]);
  return JSON.stringify([action.kind]);
}

function describeDecision(decision: ReturnType<typeof advanceSolver>): string {
  return decision.kind === 'decision'
    ? '当前窗口 ' + JSON.stringify(decision.context) + '，合法选项 ' + decision.actions.map(action =>
      action.kind === 'choose' || action.kind === 'ultimate' ? action.label : action.kind).join('、')
    : decision.kind;
}

function runRoute(configuration: BattleConfiguration, route: readonly SolverMove[], sample: Sample,
  cancelled?: () => boolean, visit?: (decision: Decision, index: number, session: BattleSession) => void) {
  const installed = assemble(configuration);
  if (!installed.ok) throw new Error(installed.diagnostics.map(d => d.reason).join(' · '));
  const session = installed.value;
  let decision = advanceSolver(session.runtime, { sample, cancelled });
  for (const [index, expected] of route.entries()) {
    const at = decision;
    const key = signature(expected);
    const match = at.kind === 'decision' ? at.actions.find(action => signature({ context: at.context, action }) === key) : undefined;
    if (!match) {
      return { session, divergence: { index, expected: signature(expected), actual: describeDecision(at) } };
    }
    if (at.kind === 'decision') visit?.(at, index, session);
    applySolverAction(session.runtime, match);
    decision = advanceSolver(session.runtime, { sample, cancelled });
  }
  return decision.kind === 'terminal' ? { session }
    : { session, divergence: { index: route.length, actual: decision.kind } };
}

export function checkSolverStability(candidate: SolverVictory, seeds: readonly number[], cancelled?: () => boolean): readonly SolverStability[] {
  const moves: { index: number; timing: string; action: string }[] = [];
  const original = runRoute(candidate.replay.configuration, candidate.route, candidate.sample, cancelled, (at, index) => {
    const { action } = candidate.route[index]!;
    if (action.kind === 'choose' || action.kind === 'ultimate')
      moves.push({ index, timing: semanticTiming(at), action: semanticAction(at, action) });
  });
  if (original.divergence) return seeds.map(seed => ({ seed, divergence: original.divergence }));
  return seeds.map(seed => {
    try {
      const assembled = assemble({ ...candidate.replay.configuration, seed });
      if (!assembled.ok) throw new Error(assembled.diagnostics.map(item => item.reason).join(' · '));
      const { runtime } = assembled.value;
      let index = 0;
      for (;;) {
        const expected = moves[index];
        const stop = advanceSolver(runtime, { sample: candidate.sample, cancelled });
        if (stop.kind === 'terminal' && !expected) return { seed, result: stop.result };
        if (stop.kind === 'decision') {
          const sameTiming = expected?.timing === semanticTiming(stop);
          const matching = sameTiming ? stop.actions.filter(action => semanticAction(stop, action) === expected.action) : [];
          if (matching.length === 1) {
            applySolverAction(runtime, matching[0]!);
            index++;
            continue;
          }
          // An unused opportunity to queue an ultimate does not require a player input.
          const forced = stop.actions.find(action => action.kind === 'advance' || action.kind === 'pass');
          if (forced && !sameTiming) {
            applySolverAction(runtime, forced);
            continue;
          }
        }
        return { seed, result: runtime.nodeResult(), divergence: { index: expected?.index ?? candidate.route.length,
          ...(expected ? { expected: expected.timing + ' · ' + expected.action } : {}), actual: describeDecision(stop) } };
      }
    } catch (error) {
      return { seed, divergence: { index: 0, actual: error instanceof Error ? error.message : '重演失败' } };
    }
  });
}

function verify(session: BattleSession, route: readonly SolverMove[], sample: Sample,
  visit?: (decision: Decision, index: number, session: BattleSession) => void): SolverVictory {
  const verified = runRoute(session.configuration, route, sample, undefined, visit);
  if (verified.divergence) throw new Error('重演分歧 ' + JSON.stringify(verified.divergence));
  const runtime = verified.session.runtime;
  const result = runtime.nodeResult();
  const actual = runtime.exportReplay();
  const expected = session.runtime.exportReplay();
  if (result.status !== 'won' || JSON.stringify(actual) !== JSON.stringify(expected)
    || JSON.stringify(result) !== JSON.stringify(session.runtime.nodeResult()))
    throw new Error('独立运行的输入、执行位置或节点结果不同');
  const events = runtime.history();
  const random = (trace: typeof events) => trace.filter(event => event.kind === 'decision');
  if (JSON.stringify(random(events)) !== JSON.stringify(random(session.runtime.history())) ||
    inputFingerprint(runtime.snapshot()) !== inputFingerprint(session.runtime.snapshot()))
    throw new Error('独立运行的随机证据或终态不同');
  const clears = events.filter(event => event.kind === 'waveCleared').map(event => event.av);
  if (clears.length < result.wavesCleared) clears.push(result.actionValue);
  return { replay: exportPortableReplay(verified.session), axis: formatOperationAxis(verified.session), result,
    route: [...route], sample, waveActionValues: clears.map((av, i) => av - (clears[i - 1] ?? 0)),
    playerInputs: route.filter(({ action, context }) => action.kind === 'ultimate' || action.kind === 'choose'
      || action.kind === 'pass' && context.kind === 'postAction').length };
}

export function solveBattle(configuration: BattleConfiguration, options: SolverOptions = {}, hooks: SolverHooks = {}): SolverResult {
  const started = performance.now();
  const budget = budgetOf(options.budget);
  const target = options.targetCycle;
  if (target !== undefined && (!Number.isSafeInteger(target) || target < 0)) throw new Error('轮次目标必须为非负整数');
  if (options.sample !== undefined && !['boundaries', 'every-step', 'windows'].includes(options.sample)) throw new Error('无效的终结技机会采样策略');
  if (options.strategy !== undefined && !['hybrid', 'rollout', 'frontier'].includes(options.strategy)) throw new Error('无效的搜索策略');
  if (options.searchSeed !== undefined && (!Number.isSafeInteger(options.searchSeed) || options.searchSeed < 0 || options.searchSeed > 0xffffffff))
    throw new Error('无效的搜索排序种子');
  const deadline = started + budget.ms;
  const random = strategyRandom(options.searchSeed ?? 1);
  const strategy = options.strategy ?? 'hybrid';
  const sample = options.sample ?? 'boundaries';
  const targetOpening = options.searchOpening === true;
  const queue: { prefix: SolverPrefix; bytes: number }[] = [];
  let prefixBytes = 0;
  let best: SolverVictory | undefined;
  let phase: SolverProgress['phase'] = 'rollout';
  let nodes = 0;
  let branches = 0;
  let pruned = 0;
  let unsupported = 0;
  let depth = 0;
  let bestWave = 0;
  let bestCycle = 0;
  let bestScore = Number.NEGATIVE_INFINITY;
  let lastProgress = -Infinity;
  let lastCheckpoint = started;
  let diagnostic: string | undefined;
  let stopReason: string | undefined;
  let verificationFailed = false;
  const current = (): SolverProgress => ({
    elapsedMs: performance.now() - started, nodes, branches, depth, bestWave, bestCycle, phase, pruned,
    unsupported, frontier: queue.length, prefixBytes, bestScore: Number.isFinite(bestScore) ? bestScore : 0,
    ...(stopReason ? { stopReason } : {}),
  });
  const prefixes = () => queue.map(item => item.prefix);
  const report = (status: SolverStatus): SolverResult => ({
    status, progress: current(), prefixes: prefixes(), ...(best ? { best } : {}), ...(diagnostic ? { diagnostic } : {}),
  });
  const notify = (force = false) => {
    const now = performance.now();
    if (force || now - lastProgress >= 500) {
      lastProgress = now;
      hooks.onProgress?.(current());
    }
    if (queue.length && now - lastCheckpoint >= 15_000) {
      lastCheckpoint = now;
      hooks.onCheckpoint?.(prefixes());
    }
  };
  const stop = () => hooks.cancelled?.() ? 'cancelled'
    : performance.now() >= deadline ? 'time' : nodes >= budget.nodes ? 'nodes' : branches >= budget.branches ? 'branches' : undefined;
  const push = (prefix: SolverPrefix) => {
    const bytes = encoder.encode(JSON.stringify(prefix)).byteLength;
    if (bytes > budget.prefixBytes) { pruned++; return; }
    queue.push({ prefix, bytes });
    prefixBytes += bytes;
    queue.sort((a, b) => b.prefix.score - a.prefix.score);
    const bucketLimit = Math.max(2, Math.ceil(budget.frontier / 4));
    if (prefix.bucket !== undefined) {
      const sameBucket = queue.filter(item => item.prefix.bucket === prefix.bucket);
      if (sameBucket.length > bucketLimit) {
        const dropped = sameBucket.at(-1)!;
        queue.splice(queue.indexOf(dropped), 1);
        prefixBytes -= dropped.bytes;
        pruned++;
      }
    }
    while (queue.length > budget.frontier || prefixBytes > budget.prefixBytes) {
      prefixBytes -= queue.pop()!.bytes;
      pruned++;
    }
  };
  const bucketOf = ({ wave, cycle, cycleRemainingAV }: Progress) =>
    [wave, cycle, Math.floor(cycleRemainingAV / 30)].join(':');

  try {
    const installed = assemble(configuration);
    if (!installed.ok) {
      diagnostic = installed.diagnostics.map(d => d.code + ' · ' + d.reason).join(' · ');
      return report('unsupported');
    }
    const { configuration: canonical, identity } = installed.value;
    const fingerprint = inputFingerprint({ configuration: canonical, identity, sample });
    const make = (opening: OpeningConfiguration) => {
      const next = assemble({ ...canonical, opening });
      if (!next.ok) throw new Error(next.diagnostics.map(d => d.code + ' · ' + d.reason).join(' · '));
      return next.value;
    };
    for (const prefix of options.seedPrefixes ?? []) {
      if (prefix.version !== 1 || prefix.identity !== fingerprint) throw new Error('恢复前缀与战斗配置、规则或采样策略不一致');
      push(prefix);
    }
    const meets = () => !!best && (target === undefined || best.result.cycle <= target);
    const advance = (session: BattleSession, maxCycle?: number) =>
      advanceSolver(session.runtime, { deadline, sample, maxCycle, cancelled: hooks.cancelled });
    const keepWinner = (session: BattleSession, route: readonly SolverMove[]) => {
      const result = session.runtime.nodeResult();
      if (result.status !== 'won' || (best && (best.result.cycle < result.cycle
        || (best.result.cycle === result.cycle && best.result.actionValue <= result.actionValue)))) return;
      const previousPhase = phase;
      phase = 'verification';
      notify(true);
      try {
        const alternatives: SolverPrefix[] = [];
        const visit = target === undefined || result.cycle <= target || strategy === 'rollout' ? undefined
          : (at: Decision, index: number, candidate: BattleSession) => {
            if (at.progress.cycle > target || at.actions.length < 2 || index % 4 !== 1) return;
            const actions = at.actions.filter(action => signature({ context: at.context, action }) !== signature(route[index]!));
            const opening = candidate.configuration.opening!;
            const replay = candidate.runtime.exportReplay();
            const score = strength(at.progress) + 14;
            for (const action of actions.slice(0, 3)) alternatives.push({
              version: 1, identity: fingerprint, opening, replay, moves: route.slice(0, index),
              alternative: { context: at.context, action }, score, bucket: bucketOf(at.progress), guide: route.slice(index + 1),
            });
          };
        best = verify(session, route, sample, visit);
        for (const alternate of alternatives) push(alternate);
        hooks.onCandidate?.(report(meets() ? 'solved' : 'ordinary-win'));
      } catch (error) {
        diagnostic = error instanceof Error ? error.message : '独立复验失败';
        verificationFailed = true;
      } finally {
        phase = previousPhase;
      }
    };

    const roll = (session: BattleSession, route: SolverMove[], policy: number, maxCycle?: number, guide?: readonly SolverMove[]) => {
      let decision = advance(session, maxCycle);
      let guideIndex = 0;
      while (decision.kind === 'decision' && !stop() && route.length < budget.depth) {
        nodes++;
        const { progress, context } = decision;
        const value = strength(progress);
        if (value > bestScore) {
          bestScore = value;
          bestWave = progress.wave;
          bestCycle = progress.cycle;
        }
        const ranked = rank(session, decision, random, policy);
        let chosen = ranked[0];
        if (guide && guideIndex < guide.length) {
          for (let i = guideIndex; i < Math.min(guide.length, guideIndex + 6); i++) {
            const key = signature(guide[i]!);
            const matched = ranked.find(({ action }) => signature({ context, action }) === key);
            if (!matched) continue;
            chosen = matched;
            guideIndex = i + 1;
            break;
          }
        }
        if (!chosen) { unsupported++; break; }
        const opening = session.configuration.opening!;
        if (strategy !== 'rollout' && (target === undefined || progress.cycle <= target)
          && ranked.length > 1 && (route.length % 3 === policy % 3 || context.kind === 'skill')) {
          const threshold = queue.length < budget.frontier ? -Infinity : queue.at(-1)!.prefix.score;
          const alternatives = ranked.filter(alternative => alternative !== chosen).slice(0, queue.length < budget.frontier / 2 ? 3 : 1);
          const replay = value + 8 >= threshold ? session.runtime.exportReplay() : undefined;
          if (replay) for (const alternative of alternatives) {
            const score = value + 8 * random() - (chosen.score - alternative.score) * 2;
            if (score < threshold) continue;
            const bucket = bucketOf(progress);
            push({ version: 1, identity: fingerprint, opening, replay, moves: [...route], bucket,
              alternative: { context, action: alternative.action }, score });
          }
        }
        const move = { context, action: chosen.action };
        route.push(move);
        depth = Math.max(depth, route.length);
        branches++;
        applySolverAction(session.runtime, move.action);
        decision = advance(session, maxCycle);
        notify();
      }
      if (decision.kind === 'terminal') {
        if (decision.result.status === 'unsupported') { unsupported++; diagnostic ??= decision.result.reason; }
        else if (decision.result.status === 'stopped') stopReason ??= decision.result.reason;
        else keepWinner(session, route);
      }
      else if (decision.kind === 'unsupported') { unsupported++; diagnostic ??= decision.reason; }
      else if (decision.kind === 'objective-pruned') pruned++;
      else if (decision.kind === 'budget') stopReason ??= 'time';
      else if (route.length >= budget.depth) { pruned++; stopReason ??= 'depth'; }
    };

    const defaultOpening = canonical.opening!;
    const team = targetOpening ? battleOpeningCapabilities(canonical) : [];
    let attempt = 0;
    const batch = strategy === 'frontier' ? 1 : budget.rolloutCount;
    const launch = () => {
      const opening = !targetOpening || (configuration.opening && attempt === 0)
        ? defaultOpening : planOpening(team, random, attempt);
      const session = make(opening);
      const runtime = new BattleRuntime(session.definition, { seed: canonical.seed ?? 1,
        budget: canonical.tickBudget ?? 100_000, checkpoints: false });
      const policy = attempt++;
      roll({ ...session, runtime }, [], policy, policy % 4 === 0 || !best ? undefined : target);
    };
    while (!stop() && !meets() && attempt < batch) launch();
    let restored = 0;
    while (!stop() && !meets() && queue.length) {
      if (targetOpening && strategy === 'hybrid' && restored > 0 && restored % 5 === 0) {
        phase = 'rollout';
        launch();
        if (meets() || stop()) break;
      }
      phase = 'frontier';
      const item = queue.shift();
      if (!item) break;
      restored++;
      const { prefix } = item;
      prefixBytes -= item.bytes;
      const session = make(prefix.opening);
      let runtime: BattleRuntime;
      try {
        runtime = BattleRuntime.replay(session.definition, prefix.replay, { checkpoints: false, cancelled: () => Boolean(stop()) });
      } catch (error) {
        if (stop()) { push(prefix); break; }
        throw error;
      }
      const at = advance({ ...session, runtime }, best ? target : undefined);
      if (at.kind === 'objective-pruned') { pruned++; continue; }
      if (at.kind === 'budget' || at.kind === 'cancelled') { push(prefix); break; }
      if (at.kind !== 'decision') throw new Error('恢复前缀没有返回原决策位置');
      const action = at.actions.find(action => signature({ context: at.context, action }) === signature(prefix.alternative));
      if (!action) throw new Error('恢复前缀的候选操作已不合法');
      applySolverAction(runtime, action);
      branches++;
      roll({ ...session, runtime }, [...prefix.moves, { context: at.context, action }], attempt++, best ? target : undefined, prefix.guide);
    }
    stopReason = meets() ? undefined : stop() ?? stopReason;
    phase = 'finished';
    notify(true);
    if (stopReason === 'cancelled') return report('cancelled');
    if (meets()) return report('solved');
    if (best) return report('ordinary-win');
    if (verificationFailed) return report('verification-failed');
    if (stopReason) return report('budget');
    return report(unsupported > 0 ? 'unsupported' : 'no-solution-found');
  } catch (error) {
    diagnostic = error instanceof Error ? error.message : '求解执行失败';
    phase = 'finished';
    notify(true);
    return report('execution-failed');
  }
}
