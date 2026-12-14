import type { DamageRequest } from './types.js';

export class DamageError extends Error {
  constructor(readonly path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = 'DamageError';
  }
}

type Fields = Record<string, unknown>;
type Range = 'finite' | 'nonnegative' | 'unit';

export function fields(input: unknown, path: string, allowed: readonly string[]): Fields {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new DamageError(path, 'expected an object');
  }
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowed.includes(key)) {
      throw new DamageError(`${path}.${String(key)}`, 'field is unsupported in this mode');
    }
    const descriptor = Object.getOwnPropertyDescriptor(input, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, 'value')) {
      throw new DamageError(`${path}.${key}`, 'expected a data field');
    }
  }
  for (const key of allowed) {
    if (key in input && !Object.hasOwn(input, key)) {
      throw new DamageError(`${path}.${key}`, 'expected an own field');
    }
  }
  return { ...input };
}

export function number(input: unknown, path: string, range: Range = 'finite'): asserts input is number {
  if (typeof input !== 'number' || !Number.isFinite(input)) {
    throw new DamageError(path, 'expected a finite number');
  }
  if (range === 'nonnegative' && input < 0) {
    throw new DamageError(path, 'expected a nonnegative number');
  }
  if (range === 'unit' && (input < 0 || input > 1)) {
    throw new DamageError(path, 'expected a number from 0 to 1');
  }
}

export function assertLevel(input: unknown, path: string): asserts input is number {
  if (typeof input !== 'number' || !Number.isInteger(input) || input <= 0) {
    throw new DamageError(path, 'expected a positive integer');
  }
}

export function option<T extends string>(input: unknown, path: string, allowed: readonly T[]): T {
  for (const value of allowed) {
    if (input === value) return value;
  }
  throw new DamageError(path, `expected one of ${allowed.join(', ')}`);
}

function optionalName(values: Fields, path: string): void {
  if (Object.hasOwn(values, 'name') && typeof values.name !== 'string') {
    throw new DamageError(`${path}.name`, 'expected a string');
  }
}

function list(input: unknown, path: string, check: (entry: unknown, path: string) => void): number {
  if (!Array.isArray(input)) throw new DamageError(path, 'expected an array');
  for (let index = 0; index < input.length; index++) {
    const entryPath = `${path}[${index}]`;
    if (!Object.hasOwn(input, index)) throw new DamageError(entryPath, 'missing array member');
    check(input[index], entryPath);
  }
  return input.length;
}

export function adjustments(values: Fields, key: string, path: string, range: Range = 'nonnegative'): number {
  if (!Object.hasOwn(values, key)) return 0;
  return list(values[key], `${path}.${key}`, (entry, entryPath) => {
    const term = fields(entry, entryPath, ['value', 'name']);
    number(term.value, `${entryPath}.value`, range);
    optionalName(term, entryPath);
  });
}

function validateBase(input: unknown): void {
  const path = 'request.base';
  const candidate = fields(input, path, ['mode', 'components', 'flat', 'value', 'name']);
  const mode = option(candidate.mode, `${path}.mode`, ['components', 'evaluated']);
  if (mode === 'evaluated') {
    const base = fields(candidate, path, ['mode', 'value', 'name']);
    number(base.value, `${path}.value`, 'nonnegative');
    optionalName(base, path);
    return;
  }
  const base = fields(candidate, path, ['mode', 'components', 'flat']);
  const components = list(base.components, `${path}.components`, (entry, entryPath) => {
    const component = fields(entry, entryPath, ['referenceValue', 'baseMultiplier', 'multiplierBonuses', 'name']);
    number(component.referenceValue, `${entryPath}.referenceValue`, 'nonnegative');
    number(component.baseMultiplier, `${entryPath}.baseMultiplier`, 'nonnegative');
    adjustments(component, 'multiplierBonuses', entryPath);
    optionalName(component, entryPath);
  });
  const flat = adjustments(base, 'flat', path, 'finite');
  if (components + flat === 0) {
    throw new DamageError(path, 'provide at least one reference component or fixed adjustment');
  }
}

export function validateCritical(input: unknown): void {
  const path = 'request.critical';
  const candidate = fields(input, path, ['mode', 'didCrit', 'critDamage', 'critRate']);
  const mode = option(candidate.mode, `${path}.mode`, ['normal', 'special', 'disabled']);
  if (mode === 'disabled') {
    fields(candidate, path, ['mode']);
    return;
  }
  if (typeof candidate.didCrit !== 'boolean') {
    throw new DamageError(`${path}.didCrit`, 'expected an explicit boolean hit outcome');
  }
  number(candidate.critDamage, `${path}.critDamage`, 'nonnegative');
  if (Object.hasOwn(candidate, 'critRate')) number(candidate.critRate, `${path}.critRate`);
}

export function validateDefense(input: unknown, path: string, allowIgnore: boolean): void {
  const keys = allowIgnore ? ['boosts', 'reductions', 'ignores'] : ['boosts', 'reductions'];
  const defense = fields(input, path, ['base', 'flat', ...keys]);
  number(defense.base, `${path}.base`, 'nonnegative');
  adjustments(defense, 'flat', path, 'finite');
  for (const key of keys) adjustments(defense, key, path);
}

export function validateResistance(input: unknown, path: string, allowPenetration: boolean): void {
  const keys = allowPenetration ? ['boosts', 'reductions', 'penetrations'] : ['boosts', 'reductions'];
  const resistance = fields(input, path, ['base', ...keys]);
  number(resistance.base, `${path}.base`);
  for (const key of keys) adjustments(resistance, key, path);
}

export function assertDamageRequest(input: unknown): asserts input is DamageRequest {
  const path = 'request';
  const request = fields(input, path, [
    'kind', 'base', 'critical', 'original', 'boosts', 'effectiveWeaken', 'attackerLevel',
    'defense', 'resistance', 'vulnerabilities', 'reductions', 'toughness',
  ]);
  option(request.kind, `${path}.kind`, ['skill', 'additional', 'dot']);
  validateBase(request.base);
  validateCritical(request.critical);
  assertLevel(request.attackerLevel, `${path}.attackerLevel`);
  number(request.effectiveWeaken, `${path}.effectiveWeaken`, 'unit');
  option(request.toughness, `${path}.toughness`, ['unbroken', 'broken', 'none']);

  validateDefense(request.defense, `${path}.defense`, true);
  validateResistance(request.resistance, `${path}.resistance`, true);

  for (const key of ['original', 'boosts', 'vulnerabilities']) adjustments(request, key, path);
  adjustments(request, 'reductions', path, 'unit');
}
