import { windowControl, type InputControl } from './input-control.js';
import type { NodeResult } from './node-objective.js';
import type { BattleRuntime } from './runtime.js';
import type { ActionKind, InputWindow, UltimateOption } from './types.js';

interface WindowAction { readonly window: string; readonly selected: string; readonly label: string }

export type SolverAction = { readonly tick: number } & (
  | (WindowAction & { readonly kind: 'choose' })
  | (WindowAction & { readonly kind: 'pass' })
  | { readonly kind: 'ultimate'; readonly actor: string; readonly skill: string; readonly label: string; readonly window?: string }
  | { readonly kind: 'advance' }
);

export interface SolverDecisionContext {
  readonly wave: number;
  readonly kind: InputWindow['kind'] | 'no-window';
  readonly origin: InputWindow['origin'] | undefined;
  readonly label: string | undefined;
  readonly control: InputControl | undefined;
  readonly actor: string | undefined;
  readonly skill: string | undefined;
  readonly actionKind: ActionKind | undefined;
  readonly position: number | undefined;
  readonly hit: number | undefined;
}

export type SolverProgress = ReturnType<BattleRuntime['searchProgress']>;

type SolverInterruption = 'unsupported' | 'cancelled' | 'budget' | 'objective-pruned';

export type SolverStop = { readonly progress: SolverProgress } & (
  | { readonly kind: 'decision'; readonly actions: readonly SolverAction[]; readonly context: SolverDecisionContext }
  | { readonly kind: 'terminal'; readonly result: NodeResult }
  | { [Kind in SolverInterruption]: { readonly kind: Kind; readonly reason: string } }[SolverInterruption]
);

export interface SolverDriverOptions {
  readonly signal?: AbortSignal;
  readonly cancelled?: (() => boolean) | undefined;
  /** Absolute performance.now() deadline. */
  readonly deadline?: number;
  readonly maxCycle?: number | undefined;
  readonly sample?: 'boundaries' | 'every-step' | 'windows';
}

function queueActions(options: readonly UltimateOption[], tick: number, window?: string): SolverAction[] {
  return options.map(option => ({ kind: 'ultimate', ...option, tick, ...(window === undefined ? {} : { window }) }));
}

function decision(runtime: BattleRuntime, actions: readonly SolverAction[], window?: InputWindow, control?: InputControl): SolverStop {
  const { actor, skill, actionKind, position, hit } = runtime.searchContext();
  const progress = runtime.searchProgress();
  return { kind: 'decision', actions, progress, context: {
    wave: progress.wave, kind: window?.kind ?? 'no-window', origin: window?.origin, label: window?.label,
    control, actor: window?.actor ?? actor, skill, actionKind, position, hit,
  } };
}

/** The only state transitions used by the solver are a legal input, a legal queue intent, or an ordinary Runtime tick. */
export function applySolverAction(runtime: BattleRuntime, action: SolverAction): void {
  const position = runtime.searchPosition();
  if (!runtime.searchSupported() || position.tick !== action.tick) throw new Error('求解选择已过期或战斗不支持正式求解');
  if (action.kind === 'ultimate') {
    runtime.queueUltimate(action.actor, action.skill, action.window);
    return;
  }
  if (action.kind === 'advance') {
    if (position.status !== 'running') throw new Error('当前不能自动结算');
    runtime.stepForSearch();
    return;
  }
  const pending = runtime.searchWindow();
  if (!pending) throw new Error('求解输入窗口已过期');
  const control = windowControl(pending.window, pending.actor);
  if (action.kind === 'choose' ? control !== 'player' :
    control === 'observation' || control === 'player' || pending.window.options.length !== 1) {
    throw new Error('求解器没有当前选择的控制权');
  }
  runtime.submit(action.window, action.selected);
}

/** Advance deterministic environment inputs, stopping only where the solver has a legal decision to make. */
export function advanceSolver(runtime: BattleRuntime, options: SolverDriverOptions = {}): SolverStop {
  if (!runtime.searchSupported()) return { kind: 'unsupported', reason: '需要正式节点目标、seeded 随机流程和正常敌方控制',
    progress: runtime.searchProgress() };
  const sample = options.sample ?? 'boundaries';
  for (;;) {
    const position = runtime.searchPosition();
    const { tick, cycle, status } = position;
    if (status !== 'running' && status !== 'waiting')
      return { kind: 'terminal', result: runtime.nodeResult(), progress: runtime.searchProgress() };
    if (options.signal?.aborted || options.cancelled?.())
      return { kind: 'cancelled', reason: '求解已取消', progress: runtime.searchProgress() };
    if (options.deadline !== undefined && performance.now() >= options.deadline)
      return { kind: 'budget', reason: '求解时间已用完', progress: runtime.searchProgress() };
    if (options.maxCycle !== undefined && cycle > options.maxCycle)
      return { kind: 'objective-pruned', reason: '已超过求解目标轮次', progress: runtime.searchProgress() };
    if (status === 'waiting') {
      const { window, actor } = runtime.searchWindow()!;
      const control = windowControl(window, actor);
      if (control !== 'player' && (control === 'observation' || window.options.length !== 1))
        return { kind: 'unsupported', reason: `未支持的决策窗口 · ${window.label} · ${window.id} · ${control}`,
          progress: runtime.searchProgress() };
      const actions = queueActions(runtime.ultimateOptions(), tick, window.id);
      if (control === 'player' || actions.length > 0) {
        for (const { id, label } of window.options)
          actions.push({ kind: control === 'player' ? 'choose' : 'pass', window: window.id, selected: id, label, tick });
        return decision(runtime, actions, window, control);
      }
      runtime.submit(window.id, window.options[0]!.id);
      continue;
    }
    if (sample === 'every-step' || sample === 'boundaries' && position.boundary) {
      const actions = queueActions(runtime.ultimateOptions(), tick);
      if (actions.length) return decision(runtime, [...actions, { kind: 'advance', tick }]);
    }
    runtime.stepForSearch();
  }
}
