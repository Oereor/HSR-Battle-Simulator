import { statKeys, whiteStatKeys } from './types.js';
import type { StatKey, StatRead, StatTarget, WhiteStatKey } from './types.js';

export class StatError extends Error {
  constructor(readonly path: string, message: string, options?: ErrorOptions) {
    super(`${path}: ${message}`, options);
    this.name = 'StatError';
  }
}

export function requireObject(value: unknown, path: string): void {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new StatError(path, 'expected an object');
  }
}

export function requireList(value: unknown, path: string): void {
  if (!Array.isArray(value)) throw new StatError(path, 'expected an array');
}

export function requireId(value: unknown, path: string): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new StatError(path, 'expected a nonempty identifier');
  }
}

export function requireOption(value: unknown, choices: readonly string[], path: string): void {
  if (typeof value !== 'string' || !choices.includes(value)) {
    throw new StatError(path, `expected one of ${choices.join(', ')}`);
  }
}

export function finite(value: number, path: string): number {
  if (!Number.isFinite(value)) throw new StatError(path, 'expected a finite number');
  return value;
}

export function isStatKey(value: string): value is StatKey {
  return statKeys.some(key => key === value);
}

export function isWhiteStat(stat: StatKey): stat is WhiteStatKey {
  return whiteStatKeys.some(key => key === stat);
}

export function validateTarget(target: StatTarget, path: string): void {
  requireObject(target, path);
  requireId(target.entity, `${path}.entity`);
  if (!isStatKey(target.stat)) throw new StatError(`${path}.stat`, 'unknown stat');
}

export function validateRead(ref: StatRead, path: string): void {
  validateTarget(ref, path);
  requireOption(ref.view, ['white', 'convertible', 'converted', 'effective'], `${path}.view`);
}
