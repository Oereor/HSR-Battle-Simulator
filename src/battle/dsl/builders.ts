import type { DslProfile, Expr, Immediate, Predicate, Selector, Task } from './ast.js';

export function defineProfile(definition: DslProfile): DslProfile { return definition; }

export const target = {
  self: (): Selector => ({ kind: 'self' }),
  selected: (): Selector => ({ kind: 'selected' }),
  livingEnemies: (): Selector => ({ kind: 'selectable', of: { kind: 'enemies' } }),
  filter: (of: Selector, where: Predicate): Selector => ({ kind: 'filter', of, where }),
  take: (of: Selector, count: Expr): Selector => ({ kind: 'take', of, count }),
};

export const expr = {
  constant: (value: number): Expr => value,
  stat: (stat: Extract<Expr, { kind: 'stat' }>['stat'], of = target.self()): Expr => ({ kind: 'stat', stat, of }),
  counter: (key: string, of = target.self()): Expr => ({ kind: 'counter', key, of }),
  mul: (left: Expr, right: Expr): Expr => ({ kind: 'mul', left, right }),
  add: (left: Expr, right: Expr): Expr => ({ kind: 'add', left, right }),
};

export const task = {
  attack: (input: Omit<Extract<Task, { kind: 'attack' }>, 'kind'>): Task => ({ kind: 'attack', ...input }),
  energy: (targets: Selector, amount: Expr): Immediate => ({ kind: 'energy', targets, amount }),
  points: (amount: Expr): Immediate => ({ kind: 'points', amount }),
  apply: (key: string, targets = target.self()): Immediate => ({ kind: 'apply', key, targets }),
  call: (id: string, args: Record<string, Expr> = {}): Task => ({ kind: 'call', id, args }),
  template: (id: string, args: Record<string, Expr> = {}): Task => ({ kind: 'template', id, args }),
};
