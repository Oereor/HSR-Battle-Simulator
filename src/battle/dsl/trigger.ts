import type { BattleView, Effect, Fact, Listener, Step } from '../types.js';
import type { Immediate, Tasks, Trigger } from './ast.js';
import type { Context } from './context.js';
import { located } from './diagnostics.js';
import { test } from './evaluate.js';

export interface Hooks {
  immediate(tasks: readonly Immediate[], ctx: Context, view: BattleView): Effect[];
  steps(tasks: Tasks, ctx: Context): Step[];
}

export function listeners(triggers: readonly Trigger[], ctx: Context, hooks: Hooks): Listener[] {
  return triggers.map((trigger, index) => {
    const path = `${ctx.path}/triggers/${index}`;
    const owner = ctx.modifier?.holder ?? ctx.self;
    const claim = () => ({ source: ctx.self, effect: JSON.stringify([path, ctx.modifier?.id]) });
    function match(event: Fact, view: BattleView): Context | undefined {
      if (trigger.scope === 'actor' && event.actor !== owner) return;
      if (trigger.scope === 'target' && event.target !== owner) return;
      if (trigger.scope === 'instance' && (!ctx.modifier || event.modifier?.id !== ctx.modifier.id)) return;
      // Keep the listener selected by the dispatch snapshot, but read the latest instance.
      const modifier = ctx.modifier && view.modifiers.find(m => m.id === ctx.modifier?.id);
      if (ctx.modifier && !modifier) return;
      const current = { ...ctx, event, path, ...(modifier && { modifier }) };
      const when = trigger.when;
      if (when !== undefined && !located(path + '/when', () => test(when, current, view))) return;
      return current;
    }
    const base = { originPath: path, kind: trigger.event, priority: trigger.priority ?? 0 };
    if (trigger.timing === 'sync') return {
      ...base, ...(trigger.oncePerAttack && { oncePerAttack: claim }),
      run(event, view) {
        const current = match(event, view);
        return current ? hooks.immediate(trigger.tasks, current, view) : [];
      },
    };
    return {
      ...base, ...(trigger.oncePerAttack && { onceStepsPerAttack: claim }),
      run: () => [],
      steps(event, view) {
        const current = match(event, view);
        return current ? hooks.steps(trigger.tasks, current) : [];
      },
    };
  });
}
