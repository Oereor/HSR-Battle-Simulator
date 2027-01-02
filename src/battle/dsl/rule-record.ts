import { validateAggregation } from '../../stat/aggregation.js';
import { damageFields } from '../damage-aggregation.js';
import type { InsertKind, Request, Step } from '../types.js';
import { events } from './schema.js';

// This is the subset of runtime records available as literal rules.
// Adding a new runtime Step does not implicitly expose it to declarations.
const required = {
  compute: ['run'], attack: ['attack'], jointAttack: ['label','attacks'], batch: ['effects'],
  enqueue: ['request'], spawn: ['entity'], depart: ['entity','reason'], advanceBatch: ['targets'],
  temporarilyDepart: ['entity','key'], returnToBattle: ['entity','key'], setActionReady: ['targets'],
  associateAction: ['entity','partner'], skillTargeting: ['actor','selection'],
  choose: ['label','input','options','select'], skillUse: ['use'], activateUltimates: ['source'],
  call: ['label','steps'], chance: ['label','probability','success'], compound: ['label','members','finish'],
  extraToughness: ['entity','layer'], breakDamage: ['actor','target','element','ratio'],
  heal: ['source','target','amount'], loseHp: ['source','target','amount'], adjustHp: ['source','target','amount'],
  syncHp: ['source','target'], fixedDamage: ['source','target','amount'],
  counter: ['entity','key','amount'], clearCounter: ['entity','key'], fieldResource: ['key','amount'],
  points: ['amount'], pointLimit: ['amount'], energy: ['entity','amount'], modifier: ['modifier'], removeModifier: ['id','reason'],
  cancelRequest: ['id','reason'], breakDelay: ['targets','reason'],
  lockToughness: ['entity','locked'], restoreToughness: ['entity'], depleteToughness: ['entity','source'],
  selfBreak: ['target','element'], exitBreak: ['target'],
  unsupported: ['reason'],
} satisfies Partial<{ [S in Step as S['kind']]: readonly (keyof S)[] }>;

const requests = new Set<string>(['ability','extra','followUp','extraAction'] satisfies InsertKind[]);
const requestFields = ['actor','label'] satisfies (keyof Request)[];
const inspection = new Set(['buff','debuff','other']);
const facts = new Set<string>(events);

export function checkRuleRecord(record: Record<string, unknown>, path: string) {
  if (Object.hasOwn(record, 'aggregation')) {
    const rules = record.aggregation;
    const at = path + '.aggregation';
    if ('amount' in record || 'stat' in record || 'reads' in record || 'operation' in record || 'layer' in record) {
      validateAggregation(rules, at);
    } else {
      if (!rules || typeof rules !== 'object' || Array.isArray(rules) || !Object.keys(rules).length) {
        throw new Error(at + ' 需要伤害乘区映射');
      }
      for (const [channel, rule] of Object.entries(rules)) {
        if (!damageFields.some(field => field === channel) || !Object.hasOwn(record, channel)) {
          throw new Error(at + ' 未声明的伤害贡献 ' + channel);
        }
        validateAggregation(rule, at + '.' + channel);
      }
    }
  }
  const { kind } = record;
  if (!Object.hasOwn(record, 'kind')) return;
  if (typeof kind !== 'string') throw new Error(path + ' 需要 kind 字符串');
  if (kind.startsWith('$') && 'run' in record) return;
  if (inspection.has(kind)) return;
  const fields = Object.hasOwn(required, kind) ? required[kind as keyof typeof required] :
    requests.has(kind) ? requestFields : facts.has(kind) ? ['run'] : undefined;
  if (!fields) throw new Error(path + ' 未知结算或事件 ' + kind);
  for (const field of fields) {
    if (!Object.hasOwn(record, field)) throw new Error(path + ' ' + kind + ' 缺少 ' + field);
  }
}

