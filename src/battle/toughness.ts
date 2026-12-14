import type { BattleView, Element, EntityState, ToughnessTrace, ToughnessRecord, Conversion } from './types.js';
import { entityAt, putEntity } from './state.js';
import type { Publish, State } from './state.js';

export interface ExtraToughness {
  readonly source: string;
  readonly maximum: number;
  readonly remaining: number;
  readonly overflow: 'carry' | 'discard' | 'unresolved';
  readonly recovery: 'restore' | 'remove' | 'unresolved';
  readonly onBreak: 'damageOnly' | 'standard' | 'unresolved';
}

export function hasWeakness(view: BattleView, target: string, element: Element): boolean {
  return !!view.entities.find(e => e.definition.id === target)?.definition.weaknesses?.includes(element) ||
    view.modifiers.some(m => m.holder === target && m.implant === element);
}

export function isBroken(entity: EntityState): boolean {
  return entity.weaknessBroken ?? (!!entity.definition.toughness && entity.toughness === 0);
}

export function planToughness(view: BattleView, defender: EntityState, actor: string, element: Element,
  base: number, bypass: number, fixed: boolean): ToughnessTrace {
  if (!Number.isFinite(base) || base < 0) throw new Error('Invalid toughness damage');
  if (bypass < 0 || bypass > 1 || !Number.isFinite(bypass)) throw new Error('Invalid weakness bypass ratio');
  const { toughness: before, extraToughness: extra } = defender;
  const { toughness: maximum = 0, id } = defender.definition;
  const matched = hasWeakness(view, id, element);
  const bypasses = view.modifiers.filter(m => m.holder === actor && m.ignoreWeakness !== undefined);
  if (bypasses.some(m => !Number.isFinite(m.ignoreWeakness) || m.ignoreWeakness! < 0 || m.ignoreWeakness! > 1))
    throw new Error('Invalid weakness bypass modifier');
  // A broken target no longer requires elemental matching, including Fugue's remaining extra bar.
  const brokenBefore = isBroken(defender);
  const ratio = matched || brokenBefore ? 1 : Math.max(bypass, ...bypasses.map(m => m.ignoreWeakness!));

  const efficiency = fixed ? 0 : view.stat(actor, 'break_efficiency');
  const potential = maximum > 0 ? Math.max(0, base * (1 + efficiency) * ratio) : 0;
  if (!Number.isFinite(potential)) throw new Error('Non-finite toughness damage');
  const locked = !!defender.toughnessLocked;
  const available = locked ? 0 : potential;
  const reduce = (value: number, amount: number) => amount > 0 && value - amount <= Number.EPSILON * maximum * 4
    ? 0 : Math.max(0, value - amount);
  const after = reduce(before, available);
  const brokenAfter = brokenBefore || before > 0 && after === 0;
  const extraBefore = extra?.remaining ?? 0;
  const residual = Math.max(0, available - before);
  if (!brokenBefore && extraBefore && residual > 0 && extra?.overflow === 'unresolved')
    throw new Error('未确认单段跨越普通与额外韧性的溢出规则');
  const extraAfter = reduce(extraBefore, brokenBefore || extra?.overflow === 'carry' ? residual : 0);
  if (extraBefore > 0 && extraAfter === 0 && extra?.onBreak === 'unresolved')
    throw new Error('未确认额外韧性击破后的附带效果');
  const extraApplied = extraBefore - extraAfter;
  const permission = view.modifiers.filter(m => m.holder === id && m.allowPreBreak).map(m => m.id);
  const implants = view.modifiers.filter(m => m.holder === id && m.implant === element).map(m => m.id);
  return { permission, implants, bypassSources: bypasses.map(m => m.id), before, after, base, potential, applied: before - after, locked, matched, ratio, efficiency, fixed,
    brokenBefore, brokenAfter, extraBefore, extraAfter, extraApplied, overflow: Math.max(0, residual - extraApplied),
    reason: !maximum ? 'noBar' : !ratio ? 'noWeakness' : locked ? 'locked' : brokenBefore ? 'broken' : 'normal' };
}

export function applyToughness(draft: State, publish: Publish, trace: ToughnessTrace, actor: string, target: string, damageId: string) {
  if (!trace.applied && !trace.extraApplied) return;
  const entity = entityAt(draft, target);
  putEntity(draft, { ...entity, toughness: trace.after, weaknessBroken: trace.brokenAfter,
    ...(entity.extraToughness ? { extraToughness: { ...entity.extraToughness, remaining: trace.extraAfter } } : {}) });
  if (trace.applied) publish({ kind: 'toughnessChanged', actor, target, damageId, amount: -trace.applied });
  if (trace.extraApplied) publish({ kind: 'toughnessChanged', actor, target, damageId, amount: -trace.extraApplied, reason: 'extra' });
}

export function eligibleGroups(records: readonly ToughnessRecord[], conversion: Conversion): ToughnessRecord[][] {
  if (!Number.isFinite(conversion.multiplier) || conversion.multiplier < 0) throw new Error('无效超击破转化倍率');
  if (conversion.multiplier === 0) return [];
  const eligible = records.filter(r => r.potential > 0 && r.reason !== 'lethal' &&
    (r.brokenBefore || conversion.acceptsPreBreak && r.permission.length > 0) && (conversion.accepts?.(r) ?? true));
  if (!eligible.length) return [];
  if (conversion.scope === 'hit') return eligible.map(r => [r]);
  if (conversion.coefficient === 'settlement') return [eligible];
  return [false, true].map(broken => eligible.filter(r => r.brokenBefore === broken)).filter(group => group.length);
}
