import type { Step } from '../types.js';
import { events } from './schema.js';

// This is the subset of runtime records available as literal rules.
// Adding a new runtime Step does not implicitly expose it to declarations.
const required = {
  compute: ['run'], attack: ['attack'], jointAttack: ['label','attacks'], batch: ['effects'],
  enqueue: ['request'], spawn: ['entity'], depart: ['entity','reason'], advanceBatch: ['targets'],
  choose: ['label','input','options','select'], skillUse: ['use'], activateUltimates: ['source'],
  heal: ['source','target','amount'], loseHp: ['source','target','amount'], adjustHp: ['source','target','amount'],
  syncHp: ['source','target'], fixedDamage: ['source','target','amount'],
  counter: ['entity','key','amount'], clearCounter: ['entity','key'], fieldResource: ['key','amount'],
  points: ['amount'], energy: ['entity','amount'], modifier: ['modifier'], removeModifier: ['id','reason'],
  unsupported: ['reason'],
} satisfies Partial<{ [K in Step['kind']]: readonly (keyof Extract<Step, { kind: K }>)[] }>;

const nested = new Set(['ability','extra','buff','debuff']);
const facts = new Set<string>(events);

export function checkRuleRecord(record: Record<string, unknown>, path: string) {
  const { kind } = record;
  if (!Object.hasOwn(record, 'kind')) return;
  if (typeof kind !== 'string') throw new Error(path + ' 需要 kind 字符串');
  if (kind.startsWith('$') && 'run' in record) return;
  if (nested.has(kind)) return;
  const fields = Object.hasOwn(required, kind) ? required[kind as keyof typeof required] :
    facts.has(kind) ? ['run'] : undefined;
  if (!fields) throw new Error(path + ' 未知结算或事件 ' + kind);
  for (const field of fields) {
    if (!Object.hasOwn(record, field)) throw new Error(path + ' ' + kind + ' 缺少 ' + field);
  }
}

