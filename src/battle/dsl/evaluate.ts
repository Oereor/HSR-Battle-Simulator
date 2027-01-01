import { isFormationTarget } from '../formation.js';
import { isLiving } from '../lifecycle.js';
import type { BattleView, EntityState } from '../types.js';
import type { DslBindings, Expr, Predicate, Selector } from './ast.js';
import { identity, type Context } from './context.js';

function entity(view: BattleView, id?: string): EntityState | undefined {
  return view.entities.find(unit => unit.definition.id === id);
}

function ids(view: BattleView, ...values: (string | undefined)[]): string[] {
  return [...new Set(values.filter((id): id is string => !!entity(view, id)))];
}

// Keep instance identity and view order until the declaration explicitly filters or sorts.
export function select(selector: Selector, ctx: Context, view: BattleView): string[] {
  const from = (of: Selector) => select(of, ctx, view);
  switch (selector.kind) {
    case 'self': return ids(view, ctx.self);
    case 'selected': return ids(view, ctx.selected);
    case 'candidate': return ids(view, ctx.candidate);
    case 'actor': return ids(view, ctx.event?.actor);
    case 'target': return ids(view, ctx.event?.target);
    case 'holder': return ids(view, ctx.modifier?.holder);
    case 'source': return ids(view, ctx.modifier?.source);
    case 'allies':
    case 'enemies': {
      const team = entity(view, ctx.self)?.definition.team;
      if (!team) return [];
      return view.entities.filter(({ definition }) => selector.kind === 'allies'
        ? definition.team === team
        : team !== 'neutral' && definition.team !== 'neutral' && definition.team !== team)
        .map(({ definition }) => definition.id);
    }
    case 'summoner':
    case 'associated':
      return ids(view, ...from(selector.of).map(id => {
        const unit = entity(view, id)!;
        return selector.kind === 'summoner' ? unit.definition.summoner : unit.actionAssociation;
      }));
    case 'living': return from(selector.of).filter(id => isLiving(entity(view, id)!));
    case 'selectable': return from(selector.of).filter(id => isFormationTarget(entity(view, id)!));
    case 'union': return [...new Set([...from(selector.left), ...from(selector.right)])];
    case 'intersection':
    case 'difference': {
      const left = from(selector.left);
      const right = new Set(from(selector.right));
      return left.filter(id => right.has(id) === (selector.kind === 'intersection'));
    }
    case 'filter': return from(selector.of).filter(candidate => test(selector.where, { ...ctx, candidate }, view));
    case 'sort': {
      const direction = selector.descending ? -1 : 1;
      return from(selector.of).map(candidate => ({ candidate, value: evaluate(selector.by, { ...ctx, candidate }, view) }))
        .sort((a, b) => direction * (a.value - b.value)).map(row => row.candidate);
    }
    case 'take': return from(selector.of).slice(0, Math.max(0, Math.trunc(evaluate(selector.count, ctx, view))));
  }
}

function lookup(values: DslBindings | undefined, key: string): number | undefined {
  return values && Object.hasOwn(values, key) ? values[key] : undefined;
}

export function evaluate(expr: Expr, ctx: Context, view: BattleView): number {
  const result = read(expr, ctx, view);
  if (!Number.isFinite(result)) throw new Error(`${ctx.path}: non-finite ${typeof expr === 'number' ? 'literal' : expr.kind}`);
  return result;
}

function read(expr: Expr, ctx: Context, view: BattleView): number {
  if (typeof expr === 'number') return expr;
  const number = (nested: Expr) => evaluate(nested, ctx, view);
  switch (expr.kind) {
    case 'points': return view.points;
    case 'eventAmount': return ctx.event?.amount ?? 0;
    case 'field': return lookup(view.fieldResources, expr.key) ?? 0;
    case 'param':
    case 'local':
    case 'binding':
    case 'value': {
      const values = expr.kind === 'param' ? ctx.params : expr.kind === 'local' ? ctx.locals :
        expr.kind === 'binding' ? ctx.compiled.bindings : ctx.modifier?.values;
      const value = lookup(values, expr.key);
      if (value === undefined) throw new Error(`${ctx.path}: undefined ${expr.kind} ${expr.key}`);
      return value;
    }
    case 'stat':
    case 'energy':
    case 'hp':
    case 'maxHp':
    case 'slot':
    case 'counter':
    case 'stacks': {
      const unit = entity(view, select(expr.of, ctx, view)[0]);
      if (!unit) return 0;
      const { id, slot } = unit.definition;
      if (expr.kind === 'stat') return view.stat(id, expr.stat);
      if (expr.kind === 'slot') return slot;
      if (expr.kind === 'counter') return unit.counters[identity(ctx.compiled.profile.id, expr.key)]
        ?? lookup(ctx.compiled.profile.counters, expr.key) ?? 0;
      if (expr.kind === 'stacks') {
        const key = identity(ctx.compiled.profile.id, expr.key);
        return view.modifiers.reduce((sum, m) => m.holder === id && m.key === key ? sum + (m.stacks ?? 1) : sum, 0);
      }
      return unit[expr.kind];
    }
    case 'trunc': return Math.trunc(number(expr.value));
    case 'if': return number(test(expr.when, ctx, view) ? expr.then : expr.else);
    case 'add': return number(expr.left) + number(expr.right);
    case 'sub': return number(expr.left) - number(expr.right);
    case 'mul': return number(expr.left) * number(expr.right);
    case 'div': {
      const left = number(expr.left);
      const right = number(expr.right);
      if (!right) throw new Error(`${ctx.path}: division by zero`);
      return left / right;
    }
    case 'min': return Math.min(number(expr.left), number(expr.right));
    case 'max': return Math.max(number(expr.left), number(expr.right));
  }
}

export function test(predicate: Predicate, ctx: Context, view: BattleView): boolean {
  if (typeof predicate === 'boolean') return predicate;
  const from = (of: Selector) => select(of, ctx, view);
  switch (predicate.kind) {
    case 'and': return predicate.items.every(item => test(item, ctx, view));
    case 'or': return predicate.items.some(item => test(item, ctx, view));
    case 'not': return !test(predicate.item, ctx, view);
    case 'compare': {
      const left = evaluate(predicate.left, ctx, view);
      const right = evaluate(predicate.right, ctx, view);
      switch (predicate.op) {
        case 'eq': return left === right;
        case 'ne': return left !== right;
        case 'lt': return left < right;
        case 'le': return left <= right;
        case 'gt': return left > right;
        case 'ge': return left >= right;
      }
    }
    case 'exists': return from(predicate.of).length > 0;
    case 'alive': return from(predicate.of).some(id => isLiving(entity(view, id)!));
    case 'selectable': return from(predicate.of).some(id => isFormationTarget(entity(view, id)!));
    case 'same':
    case 'sameTeam': {
      const key = (id: string) => predicate.kind === 'same' ? id : entity(view, id)!.definition.team;
      const left = new Set(from(predicate.left).map(key));
      return from(predicate.right).some(id => left.has(key(id)));
    }
    case 'has': {
      const key = identity(ctx.compiled.profile.id, predicate.key);
      const holders = new Set(from(predicate.of));
      return view.modifiers.some(m => m.key === key && holders.has(m.holder));
    }
    case 'skill': return (ctx.skill ?? ctx.event?.skill ?? ctx.event?.context?.skill) === predicate.id;
    case 'category': return (ctx.category ?? ctx.event?.category ?? ctx.event?.context?.skillUse?.category) === predicate.category
      || ctx.event?.categoryAliases?.includes(predicate.category) === true;
    case 'action': return ctx.event?.context?.actionKind === predicate.action;
  }
}
