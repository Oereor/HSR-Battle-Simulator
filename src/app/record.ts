import { assertDamageRequest } from '../index.js';
import type { DamageRequest, DamageResult } from '../index.js';

export interface ObservationFields {
  id: string;
  gameVersion: string | null;
  description: string;
  observation: { damage: number | null; notes: string };
}

export interface ValidationRecord extends ObservationFields {
  request: DamageRequest;
  result?: DamageResult;
}

export function emptyObservation(): ObservationFields {
  return { id: '', gameVersion: null, description: '', observation: { damage: null, notes: '' } };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseImport(text: string): ValidationRecord {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error('JSON 格式无效，请检查括号、引号和逗号。', { cause: error });
  }
  if (!isObject(data) || !Object.hasOwn(data, 'request')) {
    assertDamageRequest(data);
    return { ...emptyObservation(), request: data };
  }
  const { id, gameVersion, description, observation, request } = data;
  if (typeof id !== 'string') throw new Error('id：需要字符串');
  if (gameVersion !== null && typeof gameVersion !== 'string') throw new Error('gameVersion：需要字符串或 null');
  if (typeof description !== 'string') throw new Error('description：需要字符串');
  if (!isObject(observation)) throw new Error('observation：需要实测记录对象');
  const { damage, notes } = observation;
  if (damage !== null && (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0)) {
    throw new Error('observation.damage：需要非负有限数值或 null');
  }
  if (typeof notes !== 'string') throw new Error('observation.notes：需要字符串');
  assertDamageRequest(request);
  return { id, gameVersion, description, observation: { damage, notes }, request };
}
