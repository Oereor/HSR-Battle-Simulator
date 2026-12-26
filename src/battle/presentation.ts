import type { ActionHistoryRow, ActionKind, AttackPresentation, BattleDamageTrace, DamageEstimate, Element, ExecutionContext, Fact, Team, TraceEntry } from './types.js';
import type { DamageKind } from '../damage/types.js';

const numbers = new Intl.NumberFormat('zh-CN', {
  maximumFractionDigits: 0, roundingMode: 'trunc', signDisplay: 'negative',
});
const resourceFacts = new Set<Fact['kind']>(['pointsSpent', 'pointsGained', 'energyChanged', 'energyOverflow', 'hpChanged', 'toughnessChanged',
  'timelineAdjusted', 'resourceChanged']);
const percentages = new Intl.NumberFormat('zh-CN', {
  style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1,
  roundingMode: 'trunc', signDisplay: 'negative',
});

export const formatBattleNumber = (value: number): string => numbers.format(value);
const toughnessNumbers = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
export const formatBattleToughness = (raw: number): string => toughnessNumbers.format(raw / 3);
export const formatBattlePercent = (value: number): string => percentages.format(value);

export interface ActionDamageEntry {
  readonly target: string;
  /** Compatibility alias for creditedDamage. */
  readonly amount: number;
  readonly creditedDamage: number;
  /** Formula output or requested HP reduction before settlement, when recorded. */
  readonly theoreticalDamage?: number;
  /** Net HP decrease at this settlement, when recorded. */
  readonly hpLoss?: number;
  readonly id: string;
  readonly sequence: number;
  readonly actor?: string;
  readonly sourceTeam?: Team;
  readonly element?: Element;
  readonly kind: BattleDamageTrace['kind'] | 'fixedDamage' | 'hpChanged';
  readonly damageKind?: DamageKind;
  readonly attack?: string;
  readonly trueDamage?: boolean;
  readonly presentation?: AttackPresentation;
}

export function actionDamageEntry(event: TraceEntry): ActionDamageEntry | undefined {
  if (event.kind === 'damage') {
    const damage = event.detail as BattleDamageTrace;
    const { id, actor, target, result, creditedDamage, hpBefore, hpAfter, kind } = damage;
    const amount = creditedDamage ?? result.damage;
    return { id, sequence: event.sequence, actor, target, kind, amount, creditedDamage: amount,
      theoreticalDamage: result.damage, hpLoss: Math.max(0, hpBefore - hpAfter),
      ...(damage.sourceTeam === undefined ? {} : { sourceTeam: damage.sourceTeam }),
      ...(damage.element === undefined ? {} : { element: damage.element }),
      ...(damage.damageKind === undefined ? {} : { damageKind: damage.damageKind }),
      ...('attack' in damage ? { attack: damage.attack } : {}),
      ...('trueDamage' in damage && damage.trueDamage !== undefined ? { trueDamage: damage.trueDamage } : {}),
      ...(damage.attackPresentation === undefined ? {} : { presentation: damage.attackPresentation }) };
  }
  if (event.kind === 'event' && event.label === 'hpChanged') {
    const { target, hp, amount } = event.detail as Fact;
    if (target && hp?.includeInTotal && amount !== undefined && amount < 0)
      return factDamageEntry(event, event.detail as Fact, target, -amount, 'hpChanged');
  }
  if (event.kind === 'event' && event.label === 'fixedDamage') {
    const { target, amount, excludeFromTotal } = event.detail as Fact;
    if (excludeFromTotal) return undefined;
    if (target !== undefined && amount !== undefined)
      return factDamageEntry(event, event.detail as Fact, target, amount, 'fixedDamage');
  }
  return undefined;
}

function factDamageEntry(event: TraceEntry, fact: Fact, target: string, amount: number,
  kind: 'hpChanged' | 'fixedDamage'): ActionDamageEntry {
  const actor = fact.actor ?? event.context.actor;
  return { id: fact.id, sequence: event.sequence, target, amount, creditedDamage: amount, kind,
    ...(actor === undefined ? {} : { actor }),
    ...(fact.sourceTeam === undefined ? {} : { sourceTeam: fact.sourceTeam }),
    ...(fact.attack === undefined ? {} : { attack: fact.attack }),
    ...(fact.element === undefined ? {} : { element: fact.element }),
    ...(fact.hp === undefined ? {} : {
      theoreticalDamage: Math.max(0, -fact.hp.requested), hpLoss: Math.max(0, fact.hp.before - fact.hp.after),
    }) };
}

export function summarizeAttackDamage(history: readonly TraceEntry[]) {
  const attacks = new Map<string, {
    id: string;
    label: string;
    actor: string;
    firstSequence: number;
    lastSequence: number;
    targets: Map<string, number>;
    total: number;
  }>();
  for (const event of history) {
    if (event.kind !== 'damage') continue;
    const damage = event.detail as BattleDamageTrace;
    const { target, actor, result } = damage;
    const attack = damage.kind !== 'break' ? damage.attack : damage.id;
    let summary = attacks.get(attack);
    if (!summary) {
      summary = {
        id: attack, label: event.label, actor, firstSequence: event.sequence, lastSequence: event.sequence,
        targets: new Map(), total: 0,
      };
      attacks.set(attack, summary);
    }
    const amount = damage.creditedDamage ?? result.damage;
    summary.targets.set(target, (summary.targets.get(target) ?? 0) + amount);
    summary.total += amount;
    summary.lastSequence = event.sequence;
  }
  return [...attacks.values()];
}


export function projectActionHistory(history: readonly TraceEntry[], checkpoints: ReadonlyMap<string, string>): readonly ActionHistoryRow[] {
  const rows = new Map<string, {
    kind: ActionKind;
    label: string;
    context: ExecutionContext;
    av: number;
    sequence: number;
    trace: number[];
    randomCount: number;
    continuations: ActionHistoryRow['continuations'][number][];
    targets: Map<string, number>;
    resourceChanges: ActionHistoryRow['resourceChanges'][number][];
    damage: number;
  }>();
  for (const event of history) {
    const id = event.context.action;
    if (!id) continue;
    const fact = event.kind === 'event' ? event.detail as Fact : undefined;
    let row = rows.get(id);
    if (!row) {
      row = { kind: event.context.actionKind ?? 'system', label: event.label, context: event.context, av: event.av, sequence: event.sequence,
        trace: [], randomCount: 0, continuations: [], damage: 0, targets: new Map(), resourceChanges: [] };
      rows.set(id, row);
    }
    row.trace.push(event.sequence);
    if (event.kind === 'decision') row.randomCount++;
    if (event.kind === 'actionPlanned' || event.kind === 'turnStarted' || event.kind === 'turnEnded') {
      row.label = event.label;
      row.context = event.context;
    }
    if (fact?.kind === 'battleStarted') row.label = '进战';
    if (['waveCleared', 'waveStarted', 'phaseStarted'].includes(event.kind)) row.label = event.label;
    if (event.kind === 'defeat') row.label = '我方战败';
    if (event.kind === 'actionSuspended' || event.kind === 'actionResumed') {
      const detail = event.detail as { position: number; child?: string };
      row.continuations.push({ trace: event.sequence, kind: event.kind, ...detail });
    }
    if (fact?.kind === 'skillStarted' && fact.context?.action === id && fact.context.actor === row.context.actor) {
      row.label = fact.skillName ?? fact.skill ?? row.label;
      row.context = fact.context;
    }
    if (fact && resourceFacts.has(fact.kind)) row.resourceChanges.push({ trace: event.sequence, fact });
    const damage = actionDamageEntry(event);
    if (damage) {
      row.damage += damage.amount;
      row.targets.set(damage.target, (row.targets.get(damage.target) ?? 0) + damage.amount);
    }
  }
  let av = 0;
  return [...rows].map(([id, row], number) => {
    const deltaAV = row.av - av;
    av = row.av;
    const checkpoint = checkpoints.get(id);
    return { id, number, kind: row.kind, label: row.label, context: row.context, av, deltaAV,
      firstTrace: row.sequence, trace: row.trace, randomCount: row.randomCount, continuations: row.continuations, damage: row.damage,
      resourceChanges: row.resourceChanges, targets: [...row.targets].map(([entity, damage]) => ({ entity, damage })), ...(checkpoint ? { checkpoint } : {}) };
  });
}

export function formatEstimate(estimate: DamageEstimate): string {
  const precision = estimate.status === 'calibrated' ? '录像标定' : '未标定，暂定外推';
  return `${estimate.scenario} · ${estimate.basis} · ${precision} ×${estimate.factor}（${estimate.source}）`;
}

export function damageEstimates(history: readonly TraceEntry[], after = 0): string[] {
  const results = new Set<string>();
  for (const event of history) {
    if (event.sequence <= after || event.kind !== 'damage') continue;
    const damage = event.detail as BattleDamageTrace;
    if (damage.kind === 'regular' && damage.estimate) results.add(formatEstimate(damage.estimate));
  }
  return [...results];
}
