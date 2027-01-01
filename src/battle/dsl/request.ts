import type { BattleView, Effect } from '../types.js';
import type { Immediate } from './ast.js';
import { identity, type Context } from './context.js';
import { located } from './diagnostics.js';
import { select, test } from './evaluate.js';

export function requestEffects(task: Extract<Immediate, { kind: 'request' | 'cancel' }>,
  ctx: Context, view: BattleView): Effect[] {
  const { self: actor, compiled: { profile } } = ctx;
  const dedupeKey = identity(profile.id, task.key);
  if (task.kind === 'cancel') return view.requests
    .filter(r => r.actor === actor && r.dedupeKey === dedupeKey && r.stage !== 'executing')
    .map(r => ({ kind: 'cancelRequest', id: r.id, reason: 'withdrawn' }));
  const skill = profile.skills.find(item => item.id === task.skill)!;
  const original = task.target && select(task.target, ctx, view)[0];
  const { eligible } = task;
  return [{ kind: 'enqueue', request: {
    actor, dedupeKey, skill: skill.id, label: skill.name, kind: task.action, acrossWave: task.acrossWave,
    ...(task.priority && { priority: task.priority }), ...(task.phase && { phase: task.phase }),
    ...(eligible !== undefined && { eligible: current => located(ctx.path + '/eligible', () => {
      // Preserve the publication snapshot, but read the current instance while it exists.
      const live = ctx.modifier && current.modifiers.find(m => m.id === ctx.modifier!.id);
      return test(eligible, live ? { ...ctx, modifier: live } : ctx, current);
    }) }),
    ...((task.target || task.fallback) && { targetPolicy: {
      ...(original && { original }), fallback: task.fallback ?? 'abort',
    } }),
  } }];
}
