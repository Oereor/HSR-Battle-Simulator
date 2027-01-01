import { inputFingerprint } from '../replay-identity.js';
import { limits, type Ability, type CompiledProfile, type DslBindings, type DslModifier, type DslSkill,
  type DslProfile, type Tasks, type Trigger } from './ast.js';
import { bindingsSchema, fail, profileSchema } from './schema.js';
import { DslError } from './diagnostics.js';

export interface ValidationResult {
  ok: boolean;
  errors: readonly string[];
}

// Copy data properties without invoking accessors or toJSON. Expand shared subtrees
// like JSON does, with a ceiling to bound expansion of deeply shared declarations.
export function snapshot(input: unknown, path: string): unknown {
  const active = new Set<object>();
  let remaining = 250_000;
  function visit(value: unknown, p: string): unknown {
    if (--remaining < 0 || active.size > 128) fail(p, 'JSON 数据过大或嵌套过深');
    if (typeof value === 'boolean' || typeof value === 'string' || value === null) return value;
    if (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)) return value;
    if (typeof value !== 'object') fail(p, '需要无损 JSON 数据');
    if (active.has(value)) fail(p, 'JSON 循环引用');
    active.add(value);
    const array = Array.isArray(value);
    const proto = Object.getPrototypeOf(value);
    if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) fail(p, '需要普通 JSON 对象');
    const keys = Reflect.ownKeys(value);
    if (array && keys.length !== value.length + 1) fail(p, 'JSON 数组不能含空位或额外字段');
    const result: unknown[] = [];
    const entries: [string, unknown][] = [];
    for (const name of keys) {
      if (typeof name !== 'string') fail(p, 'JSON 不允许 Symbol');
      if (array && name === 'length') continue;
      if (array && name !== String(result.length)) fail(p, '数组索引无效');
      const at = array ? `${p}[${name}]` : p + '.' + name;
      const descriptor = Object.getOwnPropertyDescriptor(value, name);
      if (!descriptor?.enumerable || !('value' in descriptor)) fail(at, '需要可枚举的数据字段');
      const item = visit(descriptor.value, at);
      if (array) result.push(item);
      else entries.push([name, item]);
    }
    active.delete(value);
    return Object.freeze(array ? result : Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));
  }
  return visit(input, path);
}

interface Scope {
  modifier: DslModifier | undefined;
  removed?: boolean;
  event?: boolean;
  params: Set<string>;
  locals: Set<string>;
}
function scope(modifier?: DslModifier, params?: readonly string[]): Scope {
  return { modifier, params: new Set(params), locals: new Set() };
}

function checkReferences(profile: DslProfile, bindings: DslBindings): void {
  const skills = new Map<string, DslSkill>();
  for (const [index, skill] of profile.skills.entries()) {
    if (skills.has(skill.id)) fail(`skills[${index}].id`, '重复技能 ' + skill.id);
    skills.set(skill.id, skill);
  }
  const modifiers = profile.modifiers ?? {};
  const templates = profile.templates ?? {};
  const active = new Set<Ability>();
  const checked = new Map<Ability, Map<DslModifier | undefined | 'event', number>>();
  const root = scope();

  function declared(values: object | undefined, k: string, path: string, kind: string) {
    if (!values || !Object.hasOwn(values, k)) fail(path, `未声明的 ${kind} ${k}`);
  }

  // This walk receives only schema-checked expression, selector and predicate
  // trees, or an atomic task. Named dictionaries are traversed separately.
  function read(node: unknown, path: string, env: Scope, candidate = false): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach((v, i) => read(v, `${path}[${i}]`, env, candidate));
      return;
    }
    const { kind, key } = node as { kind?: string; key: string };
    switch (kind) {
      case 'binding': declared(bindings, key, path, kind); break;
      case 'counter': declared(profile.counters, key, path, kind); break;
      case 'value': declared(env.modifier?.values, key, path, kind); break;
      case 'actor': case 'target': case 'eventAmount': if (!env.event) fail(path, kind + ' 仅限事件上下文'); break;
      case 'holder': case 'source': if (!env.modifier) fail(path, kind + ' 仅限 Modifier'); break;
      case 'apply': case 'remove': case 'has': case 'stacks': declared(modifiers, key, path, 'Modifier'); break;
      case 'param': case 'local':
        if (!(kind === 'param' ? env.params : env.locals).has(key)) fail(path, `未声明的 ${kind} ${key}`);
        break;
      case 'candidate': if (!candidate) fail(path, 'candidate 仅限 filter.where、sort.by 或 apply.stacks'); break;
    }
    for (const [name, value] of Object.entries(node)) {
      const bindsCandidate = (kind === 'filter' && name === 'where') || (kind === 'sort' && name === 'by') ||
        (kind === 'apply' && name === 'stacks');
      read(value, path + '.' + name, env, candidate || bindsCandidate);
    }
  }

  function invoke(group: 'abilities' | 'templates', id: string, args: object, env: Scope, path: string): number {
    const dictionary = group === 'abilities' ? profile.abilities : templates;
    declared(dictionary, id, path, group);
    const def = dictionary[id]!;
    const params = def.params ?? [];
    for (const name of params) declared(args, name, path, '参数');
    for (const [name, value] of Object.entries(args)) {
      if (!params.includes(name)) fail(path + '.args.' + name, '未知参数');
      read(value, path + '.args.' + name, env);
    }
    return body(def, group + '.' + id, env.modifier, env.event);
  }

  function body(def: Ability, path: string, modifier?: DslModifier, event = false): number {
    if (active.has(def)) fail(path, 'Ability / Template 循环调用');
    if (active.size >= limits.depth) fail(path, '调用深度超限');
    const memo = checked.get(def) ?? new Map<DslModifier | undefined | 'event', number>();
    const binding = modifier ?? (event ? 'event' : undefined);
    const known = memo.get(binding);
    if (known !== undefined) return known;
    const env = { ...scope(modifier, def.params), event };
    if (env.params.size !== (def.params?.length ?? 0)) fail(path + '.params', '重复参数');
    active.add(def);
    const depth = 1 + block(def.tasks, path + '.tasks', env);
    if (depth > limits.depth) fail(path, '调用深度超限');
    active.delete(def);
    memo.set(binding, depth);
    checked.set(def, memo);
    return depth;
  }

  function block(tasks: Tasks, path: string, outer: Scope): number {
    const env = { ...outer, locals: new Set(outer.locals) };
    let depth = 0;
    for (const [index, task] of tasks.entries()) {
      const p = `${path}[${index}]`;
      switch (task.kind) {
        case 'let': case 'set':
          read(task.value, p + '.value', env);
          if (task.kind === 'let' && env.locals.has(task.key)) fail(p, '重复 local ' + task.key);
          if (task.kind === 'set' && !env.locals.has(task.key)) fail(p, '未声明的 local ' + task.key);
          env.locals.add(task.key);
          break;
        case 'template': case 'call':
          depth = Math.max(depth, invoke(task.kind === 'template' ? 'templates' : 'abilities', task.id, task.args ?? {}, env, p));
          break;
        case 'chance': case 'if':
          if (task.kind === 'if') read(task.when, p + '.when', env);
          else {
            if (typeof task.probability === 'number' && (task.probability < 0 || task.probability > 1)) fail(p + '.probability', '概率越界');
            read(task.probability, p + '.probability', env);
          }
          depth = Math.max(depth, block(task.then, p + '.then', env), block(task.else ?? [], p + '.else', env));
          break;
        case 'repeat': case 'choose':
          if (task.kind === 'repeat') read(task.count, p + '.count', env);
          else {
            read(task.of, p + '.of', env);
            depth = Math.max(depth, block(task.onEmpty ?? [], p + '.onEmpty', env));
          }
          depth = Math.max(depth, block(task.tasks, p + '.tasks', env));
          break;
        default:
          if (task.kind === 'request') {
            const skill = skills.get(task.skill);
            if (!skill) fail(p + '.skill', '未声明的技能 ' + task.skill);
            if ((task.target || task.fallback) && !skill.targets) fail(p, '无目标技能不能绑定目标策略');
            if (task.fallback === 'abort' && !task.target) fail(p + '.target', 'abort 必须提供原目标');
          }
          if (task.kind === 'apply' && task.parent && (!env.modifier || env.removed)) fail(p + '.parent', '缺少父 Modifier');
          if (task.kind === 'value' && env.removed) fail(p, '不能写入已移除的 Modifier');
          read(task, p, env);
      }
    }
    return depth;
  }

  function triggers(list: readonly Trigger[] = [], base: string, env: Scope) {
    list.forEach((trigger, i) => {
      const path = `${base}triggers[${i}]`;
      if (trigger.scope === 'instance' && !env.modifier) fail(path + '.scope', 'instance 仅限 Modifier');
      const listener = { ...env, event: true };
      read(trigger.when, path + '.when', listener);
      if (block(trigger.tasks, path + '.tasks', listener) >= limits.depth) fail(path, '调用深度超限');
    });
  }

  profile.skills.forEach((skill, i) => {
    const path = `skills[${i}]`;
    if ((skill.energyCost ?? 0) < 0) fail(path + '.energyCost', '能量消耗不能为负');
    if (skill.random && !skill.targets) fail(path + '.random', '缺少随机目标集合');
    read(skill.targets, path + '.targets', root);
    read(skill.legal, path + '.legal', root);
    block(skill.pay ?? [], path + '.pay', root);
    invoke('abilities', skill.ability, {}, root, path + '.ability');
  });
  triggers(profile.triggers, '', root);
  for (const [id, modifier] of Object.entries(modifiers)) {
    const env = scope(modifier);
    const path = 'modifiers.' + id + '.';
    for (const k of ['debuff', 'control', 'taunt', 'aggroRatio', 'effectiveWeaken', 'basicAsElationForGluttony']) {
      if (Object.hasOwn(modifier.values ?? {}, k)) fail(path + 'values.' + k, '引擎保留键名');
    }
    read(modifier.stats, path + 'stats', env);
    triggers(modifier.triggers, path, env);
    block(modifier.onRemove ?? [], path + 'onRemove', { ...env, removed: true, event: true });
    block(modifier.onExpire ?? [], path + 'onExpire', { ...env, removed: true, event: true });
  }
  // Also diagnose unreachable declarations and cycles before they become reachable.
  for (const [group, defs] of [['abilities', profile.abilities], ['templates', templates]] as const) {
    for (const [id, def] of Object.entries(defs)) if (!checked.has(def)) body(def, group + '.' + id);
  }
}

export function compileProfile(input: unknown, bindings: DslBindings = {}): CompiledProfile {
  let id = '?';
  try {
    const idField = input && typeof input === 'object' ? Object.getOwnPropertyDescriptor(input, 'id') : undefined;
    if (typeof idField?.value === 'string') id = idField.value;
    const profile = snapshot(input, 'profile') as DslProfile;
    const values = snapshot(bindings, 'bindings') as DslBindings;
    bindingsSchema(values, 'bindings');
    profileSchema(profile, 'profile');
    checkReferences(profile, values);
    // Feed canonical JSON as a string to preserve otherwise stripped dictionary
    // keys such as "name", "presentation" and "description".
    const inputKey = inputFingerprint(JSON.stringify(['dsl-runtime-1.1', profile, values]));
    return Object.freeze({ profile, bindings: values, inputKey });
  } catch (error) {
    throw new DslError('validation', id, error instanceof Error ? error.message : String(error), error);
  }
}

export function validateProfile(input: unknown, bindings?: DslBindings): ValidationResult {
  try {
    compileProfile(input, bindings);
    return { ok: true, errors: [] };
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : String(error)] };
  }
}
