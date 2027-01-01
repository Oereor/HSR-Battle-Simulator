import type { StatKey } from '../../stat/types.js';
import { isFormationTarget } from '../formation.js';
import { isActive } from '../lifecycle.js';
import type { PlayerData, SkillData } from '../scene-types.js';
import type { BattleView, Effect, Lifetime, Modifier, Option, Team } from '../types.js';

export function need(value: number | undefined, identity: string): number {
  if (value === undefined || !Number.isFinite(value)) throw new Error(`Missing Profile parameter: ${identity}`);
  return value;
}

export function skill(data: PlayerData, id: string): SkillData {
  const result = data.skills[id];
  if (!result) throw new Error(`Missing Profile skill: ${data.id}/${id}`);
  return result;
}

export function param(row: SkillData, index: number): number {
  return need(row.params[index], `${row.id}/${index}`);
}

export function trace(data: PlayerData, id: string, index: number): number {
  return activeTrace(data, id) ? need(data.traceParameters[id]?.[index], `${data.id}/trace/${id}/${index}`) : 0;
}

export function activeTrace(data: PlayerData, id: string): boolean {
  return data.traces.some(point => point.pointId === id && point.rawLevel > 0);
}

export function energyMax(data: PlayerData): number {
  return need(data.energyMax, `${data.id}/energyMax`);
}

export function cleanDebuffs(view: Pick<BattleView, 'modifiers'>, target: string, key: 'control' | 'debuff', count: number): Effect[] {
  return view.modifiers.filter(modifier => modifier.holder === target && modifier.dispellable !== false && modifier.values?.[key] === 1)
    .slice(0, count).map(modifier => ({ kind: 'removeModifier', id: modifier.id, reason: 'dispelled' }));
}

export function rank(data: PlayerData, id: string, index: number): number {
  return need(data.ranks[id]?.[index], `${data.id}/rank/${id}/${index}`);
}

export function entity(view: BattleView, id: string) {
  return view.entities.find(entry => entry.definition.id === id);
}

export function living(view: BattleView, team: Team) {
  return view.entities.filter(entry => entry.definition.team === team && !entry.definition.battleEvent && isActive(entry));
}

export function options(view: BattleView, team: Team): Option[] {
  return living(view, team).filter(isFormationTarget)
    .map(entry => ({ id: entry.definition.id, label: entry.definition.name }));
}

export function counter(view: BattleView, id: string, key: string): number {
  return entity(view, id)?.counters[key] ?? 0;
}

export function modifierId(view: BattleView, source: string, key: string, holder: string): string {
  return findModifier(view, source, key, holder)?.id ?? `${source}/${key}/${holder}/${view.revision}`;
}

export function findModifier(view: BattleView, source: string, key: string, holder: string) {
  return view.modifiers.find(entry => entry.source === source && entry.key === key && entry.holder === holder);
}

export interface Change {
  readonly aggregation?: import('../../stat/aggregation.js').Aggregation;
  readonly stat: StatKey;
  readonly amount: number;
  readonly operation?: 'add' | 'whiteRatio';
  readonly converted?: boolean;
}

export function buff(view: BattleView, source: string, key: string, name: string, holder: string, changes: readonly Change[],
  extra: Pick<Modifier, 'stacking' | 'lifetime' | 'stacks' | 'values' | 'live' | 'visible' | 'parent' | 'onRemove' | 'listeners' |
    'damageTaken' | 'damageDealt' | 'reviveRatio' | 'sharedRevive' | 'beforeLethalHit' | 'hpRecoveryBlockedRatio' | 'inspection' | 'dispellable' |
    'autoTargetPriority'> = {}):
  Extract<Effect, { kind: 'modifier' }> {
  const id = modifierId(view, source, key, holder);
  return { kind: 'modifier', modifier: {
    id, key, name, holder, source, ...extra,
    resolved: changes.map(({ stat, amount, operation, converted, aggregation }, index) => ({
      id: `${id}/${index}`, source: { instanceId: id, effectId: key, entity: source },
      target: { entity: holder, stat }, operation: operation ?? 'add', value: amount,
      ...(aggregation && { aggregation }),
      layer: converted === true ? 'converted' : 'convertible',
    })),
  } };
}

export function duration(view: BattleView, holder: string, turns: number): Lifetime {
  const clock = entity(view, holder);
  return { entity: holder, turns, firstTurn: (clock?.substituteTurns ?? clock?.turns ?? 0) + 1 };
}

export function pointLimitAura(view: BattleView, holder: string, name: string, delta: number): Effect[] {
  return [
    { kind: 'pointLimit', amount: view.pointLimit + delta },
    buff(view, holder, 'point-limit', name, holder, [], {
      onRemove: (event, next) => event.reason === 'holderDied'
        ? [{ kind: 'pointLimit', amount: next.pointLimit - delta }] : [],
    }),
  ];
}
