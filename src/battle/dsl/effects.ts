import type { BattleView, Effect } from '../types.js';
import type { Immediate } from './ast.js';
import { identity, type Context } from './context.js';
import { evaluate, select } from './evaluate.js';
import { modifierEffects } from './modifier.js';
import { requestEffects } from './request.js';
import type { Hooks } from './trigger.js';

const seed = (value: number) => ({ white: value, mode: 'split' as const, convertible: value, converted: 0 });

export function effects(task: Immediate, ctx: Context, view: BattleView, hooks: Hooks): Effect[] {
  const { self: source, compiled: { profile } } = ctx;
  switch (task.kind) {
    case 'apply': case 'remove': case 'value': return modifierEffects(task, ctx, view, hooks);
    case 'request': case 'cancel': return requestEffects(task, ctx, view);
    case 'field': return [{ kind: 'fieldResource', source, key: task.key, amount: evaluate(task.amount, ctx, view) }];
    case 'points': {
      const amount = evaluate(task.amount, ctx, view);
      if (!Number.isSafeInteger(amount) || amount + view.points < 0) throw new Error('Invalid skill point change');
      return [{ kind: 'points', actor: source, amount }];
    }
    case 'spawn': {
      const owner = view.entities.find(e => e.definition.id === source)!.definition;
      return [{ kind: 'spawn', entity: { id: task.id, name: task.id, profile: task.profile,
        team: owner.team, slot: task.slot, level: owner.level, summoner: source, summonSource: source,
        stats: { hp: seed(task.hp), spd: seed(task.speed), atk: seed(1), def: seed(1) } } }];
    }
    case 'depart': return select(task.targets, ctx, view).map(entity => ({ kind: 'depart', entity, reason: 'dismissed' }));
    case 'advance': case 'delay': {
      const amount = evaluate(task.amount, ctx, view);
      if (amount < 0) throw new Error('Expected nonnegative timeline ratio');
      const ratio = task.kind === 'advance' ? amount : -amount;
      return [{ kind: 'advanceBatch', targets: select(task.targets, ctx, view).map(entity => ({ entity, ratio })) }];
    }
    case 'counter': {
      const key = identity(profile.id, task.key);
      const amount = evaluate(task.amount, ctx, view);
      return select(task.targets, ctx, view).map(entity => {
        const current = view.entities.find(e => e.definition.id === entity)!.counters[key];
        const initial = profile.counters![task.key]!;
        if (!Number.isFinite((task.set ? 0 : current ?? initial) + amount)) throw new Error('Counter overflow');
        return { kind: 'counter', entity, key, amount, initial, set: task.set ?? false,
          min: -Number.MAX_VALUE, resource: { source } };
      });
    }
    case 'energy': case 'heal': case 'adjustHp': case 'loseHp': {
      const amount = evaluate(task.amount, ctx, view);
      if ((task.kind === 'heal' || task.kind === 'loseHp') && amount < 0) throw new Error('Expected nonnegative amount');
      const kind = task.kind;
      return select(task.targets, ctx, view).map(target => kind === 'energy'
        ? { kind: 'energy', entity: target, source, amount }
        : { kind, source, target, amount });
    }
  }
}
