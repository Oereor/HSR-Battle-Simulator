import { validateAggregation } from '../../stat/aggregation.js';
import { statKeys } from '../../stat/types.js';
import type { Fact } from '../types.js';
import { limits, type DslProfile, type Expr, type Immediate, type Predicate, type Selector, type Task } from './ast.js';

type Rule = (input: unknown, path: string) => void;
type Fields = Record<string, Rule>;

export function fail(path: string, reason: string): never {
  throw new Error(`${path} · ${reason}`);
}

function object(input: unknown, path: string): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(path, '需要对象');
  return input as Record<string, unknown>;
}
const text: Rule = (v, p) => {
  if (typeof v !== 'string' || !v.trim()) fail(p, '需要非空字符串');
};
const key: Rule = (v, p) => {
  text(v, p);
  if (Object.hasOwn(Object.prototype, v as string) || v === 'prototype') fail(p, '保留键名');
};
const bool: Rule = (v, p) => { if (typeof v !== 'boolean') fail(p, '需要布尔值'); };
const number: Rule = (v, p) => { if (!Number.isFinite(v)) fail(p, '需要有限数字'); };
const positive: Rule = (v, p) => { number(v, p); if ((v as number) <= 0) fail(p, '需要正数'); };
const integer = (min = 1, max = Number.MAX_SAFE_INTEGER): Rule => (v, p) => {
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) fail(p, `需要 ${min} 到 ${max} 之间的整数`);
};
const oneOf = (...values: readonly (number | string)[]): Rule => (v, p) => {
  if (!values.includes(v as string)) fail(p, '允许值 ' + values.join(', '));
};
const array = (item: Rule): Rule => (v, p) => {
  if (!Array.isArray(v)) fail(p, '需要数组');
  v.forEach((value, i) => item(value, `${p}[${i}]`));
};
const dictionary = (item: Rule): Rule => (v, p) => {
  for (const [k, value] of Object.entries(object(v, p))) {
    key(k, p + '.' + k);
    item(value, p + '.' + k);
  }
};
export const bindingsSchema = dictionary(number);
const optional = (rule: Rule): Rule => (v, p) => { if (v !== undefined) rule(v, p); };
const shape = (fields: Fields): Rule => (v, p) => {
  const record = object(v, p);
  for (const name of Object.keys(record)) if (!Object.hasOwn(fields, name)) fail(p + '.' + name, '未知字段');
  for (const [name, rule] of Object.entries(fields)) rule(Object.hasOwn(record, name) ? record[name] : undefined, p + '.' + name);
};
const variant = (cases: Record<string, Fields>, tag = 'kind'): Rule => (v, p) => {
  const kind = object(v, p)[tag];
  if (typeof kind !== 'string' || !Object.hasOwn(cases, kind)) fail(p + '.' + tag, '未知类型 ' + JSON.stringify(kind));
  shape({ [tag]: text, ...cases[kind] })(v, p);
};

const stat = oneOf(...statKeys);
const category = oneOf('elation', 'basic', 'skill', 'ultimate', 'followUp', 'extra', 'technique');
const inserts = ['followUp', 'ultimate', 'extra', 'extraAction', 'ability', 'recast'];
export const events = [
  'compoundEnded', 'battleStarted', 'turnStarted', 'turnEnded', 'ultimatePrepared', 'insertAbilityStarted',
  'skillStarted', 'skillEnded', 'skillTargetsResolved', 'actionAssociationChanged', 'attackEnded', 'damage',
  'fixedDamage', 'pointsSpent', 'pointsGained', 'energyChanged', 'energyOverflow', 'energyRecovery', 'hpChanged',
  'healed', 'modifierAdded', 'modifierChanged', 'modifierRemoved', 'entitySpawned', 'entityDied', 'toughnessBroken',
  'toughnessRecoveryDelayed', 'requestEnqueued', 'requestCancelled', 'extraTurnStarted', 'extraTurnEnded',
  'entityDeparted', 'entityTemporarilyDeparted', 'entityReturned', 'toughnessChanged', 'agChanged',
  'timelineAdjusted', 'actionStarted', 'actionCompleted', 'actionSkipped', 'resourceChanged', 'waveClearing',
  'waveStarted', 'phaseStarted', 'phaseDepleted', 'cycleStarted',
] satisfies Fact['kind'][];

// Defer recursive edges until a concrete node is checked.
const selector: Rule = (v, p) => selectorNode(v, p);
const expr: Rule = (v, p) => typeof v === 'number' ? number(v, p) : exprNode(v, p);
const nonnegative: Rule = (v, p) => {
  expr(v, p);
  if (typeof v === 'number' && v < 0) fail(p, '需要非负数');
};
const stacks: Rule = (v, p) => typeof v === 'number' ? integer()(v, p) : expr(v, p);
const predicate: Rule = (v, p) => typeof v === 'boolean' ? bool(v, p) : predicateNode(v, p);
const count = (max?: number): Rule => (v, p) => typeof v === 'number' ? integer(0, max)(v, p) : expr(v, p);
const of = { of: selector };
const set = { left: selector, right: selector };
const selectorNode = variant({
  self: {}, selected: {}, actor: {}, target: {}, holder: {}, source: {}, candidate: {}, allies: {}, enemies: {},
  summoner: of, associated: of, living: of, selectable: of, union: set, intersection: set, difference: set,
  filter: { ...of, where: predicate }, sort: { ...of, by: expr, descending: optional(bool) }, take: { ...of, count: expr },
} satisfies Record<Selector['kind'], Fields>);
const operands = { left: expr, right: expr };
const exprNode = variant({
  stat: { ...of, stat }, hp: of, maxHp: of, energy: of, slot: of, points: {}, eventAmount: {},
  field: { key }, local: { key }, param: { key }, binding: { key }, value: { key },
  counter: { ...of, key }, stacks: { ...of, key },
  add: operands, sub: operands, mul: operands, div: operands, min: operands, max: operands,
  trunc: { value: expr }, if: { when: predicate, then: expr, else: expr },
} satisfies Record<Exclude<Expr, number>['kind'], Fields>);
const predicateNode = variant({
  and: { items: array(predicate) }, or: { items: array(predicate) }, not: { item: predicate },
  compare: { ...operands, op: oneOf('eq', 'ne', 'lt', 'le', 'gt', 'ge') }, exists: of, alive: of, selectable: of,
  same: set, sameTeam: set, has: { ...of, key }, category: { category },
  action: { action: oneOf('natural', 'system', ...inserts) }, skill: { id: key },
} satisfies Record<Exclude<Predicate, boolean>['kind'], Fields>);

const amount = { targets: selector, amount: expr };
const magnitude = { targets: selector, amount: nonnegative };
const immediate = {
  energy: amount, heal: magnitude, loseHp: magnitude, adjustHp: amount, advance: magnitude, delay: magnitude,
  points: { amount: expr }, field: { key, amount: expr }, counter: { ...amount, key, set: optional(bool) },
  value: { key, amount: expr, set: optional(bool) },
  apply: { targets: selector, key, stacks: optional(stacks), parent: optional(bool) },
  remove: { targets: selector, key, own: optional(bool) },
  request: { skill: key, action: oneOf(...inserts), key, acrossWave: oneOf('retain', 'cancel'),
    priority: optional(oneOf('reaction', 'chain', 'standard', 'afterUltimate')),
    phase: optional(oneOf('open', 'actionEnd', 'waveEnd')), target: optional(selector),
    fallback: optional(oneOf('abort', 'first', 'random')), eligible: optional(predicate) },
  cancel: { key }, depart: { targets: selector },
  spawn: { id: key, profile: key, slot: integer(0), hp: positive, speed: positive },
} satisfies Record<Immediate['kind'], Fields>;
const sync = array(variant(immediate));
const tasks: Rule = array((v, p) => task(v, p));
const call = { id: key, args: optional(dictionary(expr)) };
const task = variant({
  ...immediate, let: { key, value: expr }, set: { key, value: expr }, call, template: call,
  attack: { targets: selector, element: oneOf('physical', 'fire', 'ice', 'thunder', 'wind', 'quantum', 'imaginary'),
    category: optional(category), scaling: shape({ stat, multiplier: nonnegative }),
    toughness: optional(nonnegative), hits: optional(integer(1, limits.repeat)) },
  if: { when: predicate, then: tasks, else: optional(tasks) },
  chance: { probability: expr, then: tasks, else: optional(tasks) },
  repeat: { count: count(limits.repeat), tasks }, choose: { ...of, tasks, onEmpty: optional(tasks) },
} satisfies Record<Task['kind'], Fields>);
const ability = shape({ params: optional(array(key)), tasks });
const trigger = { event: oneOf(...events), scope: optional(oneOf('actor', 'target', 'any', 'instance')),
  priority: optional(number), when: optional(predicate), oncePerAttack: optional(bool) };
const triggers = optional(array(variant({
  sync: { ...trigger, tasks: sync }, steps: { ...trigger, tasks },
}, 'timing')));
const modifier = shape({
  name: text, match: oneOf('holder', 'source', 'independent'), reapply: oneOf('replace', 'refresh', 'stack'),
  maxStacks: optional(integer()), refresh: optional(bool), pending: optional(bool), values: optional(bindingsSchema),
  lifetime: optional(shape({ turns: integer(), clock: oneOf('source', 'holder'), boundary: oneOf('start', 'end'),
    first: oneOf('current', 'next') })),
  stats: optional(array(shape({ stat, amount: expr, aggregation: optional(validateAggregation) }))), triggers, onRemove: optional(sync), onExpire: optional(sync),
});
const skill = shape({ id: key, name: text, category, ability: key, targets: optional(selector), legal: optional(predicate),
  energyCost: optional(number), insertOnly: optional(bool), random: optional(bool), pay: optional(sync) });
export const profileSchema = shape({
  dslVersion: oneOf(1), id: key, skills: array(skill), abilities: dictionary(ability),
  templates: optional(dictionary(ability)), modifiers: optional(dictionary(modifier)), counters: optional(bindingsSchema), triggers,
} satisfies Record<keyof DslProfile, Rule>);
