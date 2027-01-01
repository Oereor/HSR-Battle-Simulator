import type { BattleView, Effect, Step } from '../types.js';
import { limits, type Immediate, type Task, type Tasks } from './ast.js';
import type { Context } from './context.js';
import { DslError, located } from './diagnostics.js';
import { effects } from './effects.js';
import { evaluate, select, test } from './evaluate.js';
import type { Hooks } from './trigger.js';

interface Execution { remaining: number }
interface Frame { locals: Record<string, number>; depth: number; execution: Execution }

function current(ctx: Context, view: BattleView): Context {
  if (!ctx.modifier) return ctx;
  const modifier = view.modifiers.find(m => m.id === ctx.modifier!.id);
  return modifier ? { ...ctx, modifier } : ctx;
}

function immediate(tasks: readonly Immediate[], ctx: Context, view: BattleView): Effect[] {
  if (tasks.length > limits.tasks) throw new DslError('budget', ctx.path, 'Too many immediate tasks');
  const writes = new Set<string>();
  return tasks.flatMap((task, index) => {
    const path = ctx.path + '/tasks/' + index;
    return located(path, () => {
      const batch = effects(task, { ...ctx, path }, view, hooks);
      for (const effect of batch) {
        if (effect.kind !== 'modifier' && effect.kind !== 'removeModifier') continue;
        const id = effect.kind === 'modifier' ? effect.modifier.id : effect.id;
        if (writes.has(id)) throw new Error('Multiple writes to a modifier in one snapshot. Use steps.');
        writes.add(id);
      }
      return batch;
    });
  });
}

// Frames are allocated only after entering a battle. Declarative definitions and
// reusable callbacks never capture a mutable frame shared between executions.
function block(tasks: Tasks, ctx: Context, frame: Frame): Step[] {
  if (tasks.length > frame.execution.remaining)
    throw new DslError('budget', ctx.path, 'Task limit exceeded');
  return tasks.map((task, index) => {
    const path = ctx.path + '/tasks/' + index;
    return { kind: 'compute', originPath: path, run: view => located(path, () => {
      if (--frame.execution.remaining < 0) throw new DslError('budget', path, 'Task limit exceeded');
      const snapshot = current({ ...ctx, path, locals: { ...frame.locals } }, view);
      return execute(task, snapshot, view, frame);
    }) };
  });
}

function execute(task: Task, ctx: Context, view: BattleView, frame: Frame): Step[] {
  const { path, compiled: { profile } } = ctx;
  function branch(tasks: Tasks, suffix: string, selected = ctx.selected): Step[] {
    const child = { ...frame, locals: { ...frame.locals } };
    const steps = block(tasks, { ...ctx, path: path + suffix, selected }, child);
    return [...steps, { kind: 'compute', run: () => {
      for (const key of Object.keys(frame.locals)) frame.locals[key] = child.locals[key]!;
      return [];
    } }];
  }
  switch (task.kind) {
    case 'let': case 'set':
      frame.locals[task.key] = evaluate(task.value, ctx, view);
      return [];
    case 'call': case 'template': {
      if (frame.depth >= limits.depth) throw new DslError('depth', path, 'Call limit exceeded');
      const table = task.kind === 'call' ? 'abilities' : 'templates';
      const body = profile[table]![task.id]!;
      const params = Object.fromEntries(Object.entries(task.args ?? {}).map(([key, expr]) =>
        [key, evaluate(expr, ctx, view)]));
      const inner = { ...ctx, path: path + '/' + table + '/' + task.id, params, locals: {} };
      return [{ kind: 'call', label: task.id, steps: block(body.tasks, inner,
        { depth: frame.depth + 1, locals: {}, execution: frame.execution }) }];
    }
    case 'if': return test(task.when, ctx, view) ? branch(task.then, '/then') : branch(task.else ?? [], '/else');
    case 'repeat': {
      const count = evaluate(task.count, ctx, view);
      if (!Number.isSafeInteger(count) || count < 0 || count > limits.repeat)
        throw new DslError('repeat', path, 'Invalid repeat count ' + count);
      return Array.from({ length: count }, (_, i) => ({
        kind: 'compute', run: () => branch(task.tasks, '/repeat/' + i),
      }));
    }
    case 'chance': {
      const probability = evaluate(task.probability, ctx, view);
      if (probability < 0 || probability > 1) throw new Error('Probability outside [0,1]');
      return [{ kind: 'chance', label: path, probability: () => probability,
        success: () => branch(task.then, '/then'), failure: () => branch(task.else ?? [], '/else') }];
    }
    case 'choose': return [{ kind: 'choose', label: path, input: 'random',
      options: latest => select(task.of, ctx, latest).map(id => ({ id, label: id })),
      select: id => branch(task.tasks, '/choose', id), onEmpty: () => branch(task.onEmpty ?? [], '/onEmpty') }];
    case 'attack': {
      const targets = select({ kind: 'selectable', of: task.targets }, ctx, view);
      if (!targets.length) return [];
      const ratio = evaluate(task.scaling.multiplier, ctx, view);
      const toughness = evaluate(task.toughness ?? 0, ctx, view);
      if (ratio < 0 || toughness < 0) throw new Error('Negative attack scaling or toughness');
      return [{ kind: 'attack', attack: { actor: ctx.self, label: ctx.skill ?? path,
        category: task.category ?? ctx.category ?? 'extra', element: task.element,
        hits: Array.from({ length: task.hits ?? 1 }, () => ({
          targets, scaling: { stat: task.scaling.stat, ratio }, toughness,
        })) } }];
    }
    default: return effects(task, ctx, view, hooks);
  }
}

export const hooks: Hooks = {
  immediate,
  steps(tasks, ctx) {
    if (!tasks.length) return [];
    return [{ kind: 'compute', run: () => block(tasks, ctx, {
      locals: {}, depth: 1, execution: { remaining: limits.tasks },
    }) }];
  },
};
