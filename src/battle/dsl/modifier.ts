import type { BattleView, Effect, Lifetime, Modifier } from '../types.js';
import type { DslModifier, Immediate } from './ast.js';
import { context, identity, type Context } from './context.js';
import { evaluate, select } from './evaluate.js';
import { listeners, type Hooks } from './trigger.js';

function lifetime(def: DslModifier, view: BattleView, holder: string, source: string, previous?: Modifier): Lifetime | undefined {
  const life = def.lifetime;
  if (!life) return;
  if (previous && def.refresh === false) return previous.lifetime;
  const entity = life.clock === 'source' ? source : holder;
  const clock = view.entities.find(e => e.definition.id === entity);
  if (!clock) throw new Error(`Missing modifier clock ${entity}`);
  const turn = clock.substituteTurns ?? clock.turns;
  const firstTurn = life.first === 'current' && view.active === entity ? turn : turn + 1;
  return { entity, firstTurn, boundary: life.boundary, turns: life.turns };
}

function apply(task: Extract<Immediate, { kind: 'apply' }>, holder: string, ctx: Context, view: BattleView, hooks: Hooks): Effect {
  const { compiled, self: source } = ctx;
  const def = compiled.profile.modifiers?.[task.key];
  if (!def) throw new Error(`${ctx.path}: unknown modifier ${task.key}`);
  const key = identity(compiled.profile.id, task.key);
  const group = def.match === 'holder' ? key : JSON.stringify([key, source]);
  const match = def.match === 'independent' ? undefined : view.modifiers.find(m =>
    m.key === key && m.holder === holder && (def.match === 'holder' || m.source === source));
  const previous = def.reapply !== 'replace' && match?.source === source ? match : undefined;
  const id = previous?.id ?? JSON.stringify([key, holder, source, view.revision, ctx.path]);
  const parent = task.parent ? ctx.modifier?.id : previous?.parent;
  if (task.parent) {
    let ancestor = view.modifiers.find(m => m.id === parent);
    if (!ancestor) throw new Error(`${ctx.path}: missing live modifier parent`);
    const seen = new Set([match?.id]);
    while (ancestor) {
      if (seen.has(ancestor.id)) throw new Error(`${ctx.path}: cyclic modifier parent`);
      seen.add(ancestor.id);
      const next: string | undefined = ancestor.parent;
      ancestor = next ? view.modifiers.find(m => m.id === next) : undefined;
    }
  }
  const amount = evaluate(task.stacks ?? 1, { ...ctx, candidate: holder }, view);
  if (!Number.isSafeInteger(amount) || amount < 1) throw new Error(`${ctx.path}: expected positive integer stacks`);
  const total = def.reapply === 'stack' ? (match?.stacks ?? 0) + amount : previous?.stacks ?? amount;
  const stacks = Math.min(def.maxStacks ?? Number.MAX_SAFE_INTEGER, total);
  const life = lifetime(def, view, holder, source, previous);
  const instance: Modifier = {
    id, key, name: def.name, source, holder, stacks,
    ...(def.pending && { clearOnFinalWave: true }),
    ...(parent && { parent }),
    ...(life && { lifetime: life }),
    ...(def.values && { values: previous?.values ?? def.values }),
    ...(def.match !== 'independent' && { stacking: { policy: 'replace', group } }),
  };
  // Listener closures retain only definition and identity, never the caller's frame.
  const base = context(compiled, source, 'modifiers/' + task.key);
  const active = { ...base, modifier: instance };
  const modifier: Modifier = {
    ...instance,
    resolved: def.stats?.map(({ stat, amount, aggregation }, index) => ({
      ...(aggregation && { aggregation }),
      id: `${id}/${index}`, source: { instanceId: id, effectId: key, entity: source },
      target: { entity: holder, stat }, operation: 'add', layer: 'convertible',
      value: evaluate(amount, { ...active, path: `${base.path}/stats/${index}` }, view),
    })) ?? [],
    listeners: listeners(def.triggers ?? [], active, hooks),
    ...((def.onRemove || def.onExpire) && {
      onRemove(event, latest) {
        const snapshot = { ...base, event, modifier: event.modifier ?? instance };
        return [
          ...hooks.immediate(def.onRemove ?? [], { ...snapshot, path: base.path + '/onRemove' }, latest),
          ...(event.reason === 'expired'
            ? hooks.immediate(def.onExpire ?? [], { ...snapshot, path: base.path + '/onExpire' }, latest) : []),
        ];
      },
    }),
  };
  return { kind: 'modifier', modifier };
}

export function modifierEffects(task: Extract<Immediate, { kind: 'value' | 'apply' | 'remove' }>,
  ctx: Context, view: BattleView, hooks: Hooks): Effect[] {
  if (task.kind === 'value') {
    const modifier = view.modifiers.find(m => m.id === ctx.modifier?.id);
    if (!modifier?.values || !Object.hasOwn(modifier.values, task.key)) {
      throw new Error(`${ctx.path}: missing live modifier value ${task.key}`);
    }
    const value = (task.set ? 0 : modifier.values[task.key]!) + evaluate(task.amount, { ...ctx, modifier }, view);
    if (!Number.isFinite(value)) throw new Error(`${ctx.path}: non-finite modifier value ${task.key}`);
    return [{ kind: 'modifier', modifier: { ...modifier, values: { ...modifier.values, [task.key]: value } } }];
  }
  const targets = select(task.targets, ctx, view);
  if (task.kind === 'apply') return targets.map(holder => apply(task, holder, ctx, view, hooks));
  const key = identity(ctx.compiled.profile.id, task.key);
  return view.modifiers.filter(m => m.key === key && targets.includes(m.holder) && (!task.own || m.source === ctx.self))
    .map(m => ({ kind: 'removeModifier', id: m.id, reason: 'removed' }));
}
