import { isImmediateBreak } from '../../damage/special.js';
import { aggregateContributions } from '../../stat/aggregation.js';
import { hasAttackCategory, hasDamageCategory } from '../attack-category.js';
import { effectProbability } from '../break.js';
import { quotePayment } from '../payment.js';
import { depletedPhase } from '../phase.js';
import { effectiveShield, isShieldGrant } from '../shield.js';
import { hasWeakness, isBroken } from '../toughness.js';
import { inputFingerprint } from '../replay-identity.js';
import type { BattleView, Skill } from '../types.js';
import { checkRuleRecord } from './rule-record.js';
import { snapshot } from './validation.js';
import { DslError } from './diagnostics.js';
import { limits } from './ast.js';
import { activeTrace, buff, cleanDebuffs, counter, duration, energyMax, entity, findModifier, living,
  modifierId, need, options, param, pointLimitAura, rank, skill, trace } from '../profiles/queries.js';
import { attack, basic, grantEnergy } from '../profiles/skill-steps.js';
import { highestScoringEnemy } from '../profiles/target-scoring.js';
import { aggroTargets } from '../profiles/aggro.js';
import { availableEnemySlots, formationTargets, isFormationOccupant, formationNeighbors, formationOccupants, formationPosition, isFormationTarget } from '../formation.js';
import { isActive, isLiving, matchesAliveMask } from '../lifecycle.js';
import { energyGain, resolveEnergyOwner, teamEnergyTargets } from '../energy.js';

// A rule builds values, Effects and Steps. Only the runtime can commit them.
type Dict = Record<string, unknown>;
type Frame = Record<string, unknown>;
const execution = Symbol('execution');
type Scope = Frame & { [execution]: { depth: number; calls: number } };
type Read = (frame: Frame) => unknown;
type Invoke = (...values: unknown[]) => unknown;
type Block = (frame: Frame) => { result: unknown } | undefined;
type Binding = string | Record<string, string>;
export interface RuleTemplate {
  params: readonly (Binding | { bind: Binding; fallback: RuleValue })[];
  steps: readonly RuleClause[];
}
export type RuleValue = string | boolean | number | null | readonly RuleValue[] | { readonly [key: string]: RuleValue };
export type RuleClause =
  | { let: Binding; value: RuleValue }
  | { when: RuleValue; then: readonly RuleClause[]; else?: readonly RuleClause[] }
  | { each: RuleValue; as: Binding; steps: readonly RuleClause[] }
  | { append: string; items: readonly RuleValue[] }
  | { reject: 'invalid'; args: readonly RuleValue[] }
  | { yield: RuleValue };
export interface RuleProfile {
  dslVersion: 2;
  id: string;
  constants: Record<string, RuleValue>;
  templates: Record<string, RuleTemplate>;
  entries: Record<string, string>;
}

const primitives = { activeTrace, buff, cleanDebuffs, counter, duration, energyMax, entity, findModifier,
  living, modifierId, need, options, param, rank, skill, trace, attack, basic, grantEnergy, highestScoringEnemy,
  formationTargets, isFormationOccupant, aggroTargets,
  availableEnemySlots: (units: BattleView['entities'], capacity?: number, releasing?: readonly string[]) =>
    availableEnemySlots(units, capacity, releasing && new Set(releasing)),
  formationNeighbors, formationOccupants, formationPosition, isFormationTarget, isLiving, energyGain, String,
  pointLimitAura, hasAttackCategory, hasDamageCategory, effectProbability, hasWeakness, isBroken,
  isImmediateBreak, aggregateContributions, resolveEnergyOwner, isActive, matchesAliveMask, effectiveShield,
  isShieldGrant, depletedPhase, quotePayment, Number, teamEnergyTargets,
  fromPairs: (pairs: unknown) => Object.fromEntries(list(pairs, 'fromPairs').map(pair => {
    const row = list(pair, 'fromPairs');
    if (row.length !== 2) throw new Error('fromPairs 需要键值对');
    return [key(row[0]), row[1]];
  })),
  totalAmount: (rows: { amount: number }[]) => rows.reduce((acc, row) => acc + row.amount, 0) };
const callable = new WeakSet<object>(Object.values(primitives));
const basics = new WeakSet<object>();
const forbidden = new Set(['constructor', 'prototype', '__proto__']);
function key(value: unknown): string {
  if ((typeof value !== 'string' && typeof value !== 'number') || forbidden.has(String(value))) {
    throw new Error('非法字段或引用 ' + String(value));
  }
  return String(value);
}
function field(value: unknown, k: unknown): unknown {
  if (value == null || k == null) return undefined;
  const name = key(k);
  return Object.hasOwn(value, name) ? (value as Dict)[name] : undefined;
}
function record(value: unknown, path: string, keys?: string[]): Dict {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(path + ' 需要对象');
  if (keys && Object.keys(value).some(k => !keys.includes(k))) throw new Error(path + ' 未知字段，允许 ' + keys.join('/'));
  return value as Dict;
}
function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(path + ' 需要列表');
  return value;
}
function invoke(value: unknown, path: string): Invoke {
  if (typeof value !== 'function' || !callable.has(value)) throw new Error(path + ' 未声明的规则');
  return value as Invoke;
}
function declare(binding: unknown, names: Set<string>, path: string) {
  const pairs = typeof binding === 'string' ? [['', binding]] : Object.entries(record(binding, path));
  const entries = pairs.map(([from, to]) => {
    if (typeof to !== 'string' || !/^[a-zA-Z_]\w*$/.test(to)) throw new Error(path + ' 参数名无效');
    names.add(key(to));
    return [key(from), to] as const;
  });
  return (frame: Frame, value: unknown) => {
    for (const [from, to] of entries) Object.defineProperty(frame, to, {
      value: from ? field(value, from) : value, writable: true, configurable: true, enumerable: true,
    });
  };
}
function reference(value: unknown, names: Set<string>, path: string) {
  if (typeof value !== 'string' || !names.has(value)) throw new Error(path + ' 未定义引用 ' + String(value));
  return value;
}
function template(input: unknown, outer: Set<string>, path: string): Read {
  const obj = record(input, path, ['params', 'steps']);
  const names = new Set(outer);
  const params = list(obj.params, path + '.params').map(p => {
    const spec = typeof p === 'object' && p && 'fallback' in p ? record(p, path, ['bind', 'fallback']) : undefined;
    const fallback = spec && expression(spec.fallback, names, path);
    const set = declare(spec ? spec.bind : p, names, path);
    return (frame: Frame, v: unknown) => set(frame, v === undefined && fallback ? fallback(frame) : v);
  });
  const run = block(obj.steps, names, path);
  return parent => {
    const rule = (...args: unknown[]) => {
      const budget = (parent as Scope)[execution];
      if (budget.depth === 0) budget.calls = 0;
      if (budget.depth >= limits.depth || ++budget.calls > limits.tasks) {
        throw new DslError('limit', path, '规则调用深度或次数超限');
      }
      budget.depth++;
      try {
        const frame = Object.create(parent) as Frame;
        for (let i = 0; i < params.length; i++) params[i]!(frame, args[i]);
        return run(frame)?.result;
      } finally { budget.depth--; }
    };
    callable.add(rule);
    return rule;
  };
}
function block(input: unknown, names: Set<string>, parent: string, outputs = new Set<string>()): Block {
  const steps = list(input, parent + '.steps').map((item, i): Block => {
    const path = parent + '.steps[' + i + ']';
    const step = record(item, path);
    const read = (v: unknown) => expression(v, names, path);
    if ('yield' in step) {
      record(item, path, ['yield']);
      const value = read(step.yield);
      return f => ({ result: value(f) });
    }
    if ('let' in step) {
      record(item, path, ['let', 'value']);
      // A delayed local rule may refer to itself. Ordinary let values see only earlier bindings.
      const recursive = typeof step.let === 'string' && Array.isArray(step.value) && step.value[0] === '@rule';
      const value = recursive ? expression(step.value, new Set([...names, key(step.let)]), path) : read(step.value);
      const bind = declare(step.let, names, path);
      if (typeof step.let === 'string') outputs.add(step.let);
      return f => { bind(f, value(f)); return undefined; };
    }
    if ('when' in step) {
      record(item, path, ['when', 'then', 'else']);
      const test = read(step.when);
      const yes = block(step.then, new Set(names), path + '.then', new Set(outputs));
      const no = block(step.else ?? [], new Set(names), path + '.else', new Set(outputs));
      return f => (test(f) ? yes : no)(Object.create(f));
    }
    if ('each' in step) {
      record(item, path, ['each', 'as', 'steps']);
      const source = read(step.each);
      const inner = new Set(names);
      const bind = declare(step.as, inner, path);
      const run = block(step.steps, inner, path, new Set(outputs));
      return f => {
        const members = list(source(f), path);
        if (members.length > limits.repeat) throw new DslError('limit', path, '遍历次数超限');
        for (const member of members) {
          const local = Object.create(f);
          bind(local, member);
          const result = run(local);
          if (result) return result;
        }
        return undefined;
      };
    }
    if ('append' in step) {
      record(item, path, ['append', 'items']);
      const name = reference(step.append, outputs, path);
      const items = read(list(step.items, path));
      return f => {
        const output = list(f[name], path);
        let local = f;
        while (!Object.hasOwn(local, name)) local = Object.getPrototypeOf(local);
        if (Object.isFrozen(local)) throw new Error(path + ' 不能修改常量');
        local[name] = [...output, ...list(items(f), path)];
        return undefined;
      };
    }
    if (step.reject === 'invalid') {
      record(item, path, ['reject', 'args']);
      const args = read(list(step.args, path));
      return f => {
        const values = list(args(f), path);
        throw new Error(path + ' ' + values[0]);
      };
    }
    throw new Error(path + ' 未知规则步骤');
  });
  return f => {
    for (const run of steps) {
      const result = run(f);
      if (result) return result;
    }
    return undefined;
  };
}

function expression(input: unknown, names: Set<string>, path: string): Read {
  if (input === undefined) throw new Error(path + ' 缺少表达式');
  if (typeof input === 'string' && input.startsWith('$')) {
    const [first, ...fields] = input.slice(1).split('.').map(key);
    const root = reference(first, names, path);
    return f => {
      let value = f[root];
      for (const prop of fields) value = field(value, prop);
      return value;
    };
  }
  if (!input || typeof input !== 'object') return () => input;
  const read = (v: unknown, k: string | number) => expression(v, names, path + '.' + k);
  if (!Array.isArray(input)) {
    checkRuleRecord(input as Dict, path);
    const fields = Object.entries(input).map(([k,v]) => [key(k), read(v,k)] as const);
    return f => {
      const result: Dict = {};
      for (const [k, value] of fields) result[k] = value(f);
      return result;
    };
  }
  if (typeof input[0] !== 'string' || !input[0].startsWith('@')) {
    const items = input.map((v,i) => {
      const spread = Array.isArray(v) && v[0] === '@spread' && v.length === 2;
      return { spread, value: read(spread ? v[1] : v, i) };
    });
    return f => {
      const result: unknown[] = [];
      for (const item of items) {
        const value = item.value(f);
        if (item.spread) result.push(...list(value, path));
        else result.push(value);
      }
      return result;
    };
  }
  const [op, ...args] = input;
  if (op === '@rule' && args.length === 1) return template(args[0], names, path);
  if (op === '@call') {
    const name = reference(args[0], names, path);
    const values = args.slice(1).map(read);
    return f => {
      const fn = invoke(f[name], path);
      const result = fn(...values.map(v => v(f)));
      if (fn === basic) basics.add(result as object);
      return result;
    };
  }
  if (op === '@min' || op === '@max') {
    const numbers = expression(args, names, path);
    return f => (op === '@min' ? Math.min : Math.max)(...numbers(f) as number[]);
  }
  const values = args.map(read);
  const at = (index: number, f: Frame) => values[index]!(f);
  const a = (f: Frame) => at(0, f);
  const b = (f: Frame) => at(1, f);
  const all = (f: Frame) => values.map(v => v(f));
  const arity = (n: number) => {
    if (args.length !== n) throw new Error(path + ' ' + op + ' 需要 ' + n + ' 个参数');
  };
  switch (op) {
    case '@missing': arity(0); return () => undefined;
    case '@text': return f => all(f).join('');
    case '@merge': return f => Object.assign({}, ...all(f));
    case '@negate': arity(1); return f => -Number(a(f));
    case '@not': arity(1); return f => !a(f);
    case '@slice':
      if (args.length !== 2) arity(3);
      return f => list(a(f), path).slice(Number(b(f)), args.length === 3 ? Number(at(2, f)) : undefined);
    case '@reduce':
      arity(3);
      return f => list(a(f), path).reduce(invoke(b(f), path), at(2, f));
    case '@flat': arity(1); return f => list(a(f), path).flat();
    case '@toReversed': arity(1); return f => list(a(f), path).toReversed();
    case '@abs': arity(1); return f => Math.abs(Number(a(f)));
    case '@ceil': arity(1); return f => Math.ceil(Number(a(f)));
    case '@currentDamage': arity(1); return f => (a(f) as { currentDamage(): number } | undefined)?.currentDamage();
    case '@floor': arity(1); return f => Math.floor(Number(a(f)));
    case '@isSafeInteger': arity(1); return f => Number.isSafeInteger(a(f));
    case '@isFinite': arity(1); return f => Number.isFinite(a(f));
    case '@unique': arity(1); return f => [...new Set(list(a(f), path))];
    case '@if': arity(3); return f => a(f) ? b(f) : at(2,f);
    case '@stat':
      if (args.length !== 4) arity(3);
      return f => (a(f) as BattleView).stat(...values.slice(1).map(v => v(f)) as Parameters<BattleView['stat']>);
    case '@plan':
      arity(4);
      return f => {
        const skill = a(f) as Skill;
        if (!basics.has(skill)) throw new Error(path + ' 仅允许通用普攻');
        return skill.plan(...values.slice(1).map(v => v(f)) as Parameters<Skill['plan']>);
      };
  }
  arity(2);
  switch (op) {
    case '@%': return f => Number(a(f)) % Number(b(f));
    case '@**': return f => Number(a(f)) ** Number(b(f));
    case '@startsWith': return f => String(a(f)).startsWith(String(b(f)));
    case '@get': return f => field(a(f), b(f));
    case '@entry': return f => ({ [key(a(f))]: b(f) });
    case '@&&': return f => a(f) && b(f);
    case '@||': return f => a(f) || b(f);
    case '@??': return f => a(f) ?? b(f);
    case '@===': return f => a(f) === b(f);
    case '@!==': return f => a(f) !== b(f);
    case '@+': return f => (a(f) as number) + (b(f) as number);
    case '@-': return f => Number(a(f)) - Number(b(f));
    case '@*': return f => Number(a(f)) * Number(b(f));
    case '@/': return f => Number(a(f)) / Number(b(f));
    case '@<': return f => Number(a(f)) < Number(b(f));
    case '@>': return f => Number(a(f)) > Number(b(f));
    case '@<=': return f => Number(a(f)) <= Number(b(f));
    case '@>=': return f => Number(a(f)) >= Number(b(f));
    case '@indexOf': return f => list(a(f), path).indexOf(b(f));
    case '@includes': return f => list(a(f), path).includes(b(f));
    case '@copies':
    case '@repeat': return f => {
      const count = Number(a(f));
      if (!Number.isInteger(count) || count < 0 || count > limits.repeat) throw new Error(path + ' 重复次数无效');
      const value = b(f);
      return op === '@copies' ? Array(count).fill(value) : Array.from({ length: count }, invoke(value, path));
    };
    case '@toSorted':
    case '@findIndex':
    case '@some':
    case '@find':
    case '@map':
    case '@flatMap':
    case '@filter': return f => {
      const source = a(f);
      if (source == null) return undefined;
      const rows = list(source, path);
      const rule = invoke(b(f), path);
      switch (op) {
        case '@toSorted': return rows.toSorted((left, right) => Number(rule(left, right)));
        case '@findIndex': return rows.findIndex(rule);
        case '@some': return rows.some(rule);
        case '@find': return rows.find(rule);
        case '@filter': return rows.filter(rule);
        case '@flatMap': return rows.flatMap(rule);
        default: return rows.map(rule);
      }
    };
    default: throw new Error(path + ' 未知表达式 ' + op);
  }
}

export const ruleSemantics = 'dsl-runtime-2.3';

export function compileRules(input: unknown, library?: unknown) {
  const module = (v: unknown) => {
    const data = record(snapshot(v, 'rules'), 'rules', ['dslVersion','id','constants','templates','entries']);
    if (data.dslVersion !== 2 || typeof data.id !== 'string' || !data.id) throw new Error('需要 DSL v2 及非空 id');
    for (const section of ['constants','templates','entries']) record(data[section], section);
    return data as unknown as RuleProfile;
  };
  try {
    const profile = module(input);
    const shared = library === undefined ? undefined : module(library);
    const root: Frame = Object.assign(Object.create(null), primitives);
    (root as Scope)[execution] = { depth: 0, calls: 0 };
    const names = new Set(Object.keys(root));
    for (const pack of shared ? [shared, profile] : [profile]) {
      for (const name of [...Object.keys(pack.constants), ...Object.keys(pack.templates)]) {
        if (names.has(key(name))) throw new Error(pack.id + ' 重复定义 ' + name);
        names.add(name);
      }
      for (const [name, rule] of Object.entries(pack.templates)) {
        root[name] = template(rule, names, pack.id + '.templates.' + name)(root);
      }
      // Scalar bindings precede tables with computed keys.
      const constants = Object.entries(pack.constants);
      for (const [name, value] of constants.sort((a,b) => Number(typeof a[1] === 'object') - Number(typeof b[1] === 'object'))) {
        const path = pack.id + '.constants.' + name;
        root[name] = snapshot(expression(value, names, path)(root), path);
      }
      for (const [entry, name] of Object.entries(pack.entries)) {
        if (typeof name !== 'string' || !Object.hasOwn(pack.templates, name)) throw new Error(pack.id + ' 入口引用无效 ' + entry);
      }
    }
    Object.freeze(root);
    const identity = inputFingerprint(JSON.stringify([ruleSemantics, profile, shared]));
    return {
      profile, identity,
      bind: (...args: unknown[]) => inputFingerprint([identity, args]),
      run<T>(entry: string, ...args: unknown[]): T {
        const name = field(profile.entries, entry);
        if (typeof name !== 'string') throw new DslError('reference', profile.id, '未知入口 ' + entry);
        return invoke(root[name], name)(...args) as T;
      },
    };
  } catch (e) {
    throw new DslError('validation', 'rules', e instanceof Error ? e.message : String(e), e);
  }
}

