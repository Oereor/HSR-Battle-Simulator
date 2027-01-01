import { isPresent } from './lifecycle.js';
import { effectiveShield } from './shield.js';
import type { BattleRuntime } from './runtime.js';
import { actionDamageEntry } from './presentation.js';
import type { BattleDamageTrace, BattleSnapshot, ExecutionContext, Fact, InputWindow } from './types.js';

export type VerificationBoundary = 'openingComplete' | 'inputOpened' | 'actionCompleted' | 'turnEnded' |
  'attackCompleted' | 'hit' | 'fixedDamage' | 'heal' | 'waveStarted' | 'waveCleared' | 'phaseStarted' | 'scenarioCompleted';

export interface SemanticAnchor {
  readonly wave: number;
  readonly phase?: number;
  readonly boundary: VerificationBoundary;
  readonly actor?: string;
  readonly target?: string;
  readonly targetHpDepleted?: boolean;
  readonly skill?: string;
  readonly requestKind?: ExecutionContext['requestKind'];
  readonly windowKind?: InputWindow['kind'];
  readonly windowOrigin?: InputWindow['origin'];
  readonly label?: string;
  /** One-based occurrence within the points matching the other fields. */
  readonly occurrence?: number;
}

type Scalar = number | boolean | string;
type MetricValue = Scalar | readonly string[];
type DisplayFormat = 'integerTruncated' | 'integerCeiling' | 'percentTruncated' | 'toughnessDisplayed';

export type ObservationComparison =
  | { readonly kind: 'oneOf'; readonly values: readonly number[]; readonly format?: DisplayFormat }
  | { readonly kind: 'digitPattern'; readonly pattern: string; readonly format: DisplayFormat }
  | { readonly kind: 'change'; readonly from: SemanticAnchor; readonly direction: 'increase' | 'decrease' | 'same' }
  | { readonly kind: 'exact'; readonly value: Scalar }
  | { readonly kind: 'display'; readonly value: number; readonly format: DisplayFormat; readonly integerTolerance?: 1 }
  | { readonly kind: 'range'; readonly min: number; readonly max: number }
  | { readonly kind: 'sequence' | 'partialOrder'; readonly value: readonly string[] }
  | { readonly kind: 'presence'; readonly value: boolean }
  | { readonly kind: 'unknown'; readonly reason: string };

export interface ObservationMetric {
  readonly metric: string;
  readonly entity?: string;
  readonly comparison: ObservationComparison;
}

export interface GameObservation {
  readonly id: string;
  readonly evidence: { readonly video: string; readonly pts: number };
  readonly anchor: SemanticAnchor;
  readonly observations: readonly ObservationMetric[];
  readonly note?: string;
}

export interface SimulationPoint {
  readonly anchor: Omit<SemanticAnchor, 'occurrence'>;
  readonly trace: number;
  readonly revision: number;
  readonly checkpoint?: string;
  readonly metrics: readonly { readonly metric: string; readonly entity?: string; readonly value: MetricValue }[];
  readonly presentEntities?: readonly string[];
}

const outcomes = ['matched', 'mismatched', 'compatibleRandomBranch', 'localRandomMatch', 'insufficientEvidence', 'unsupportedMetric', 'unaligned'] as const;
type ObservationOutcome = typeof outcomes[number];

interface ObservationResult {
  readonly id: string;
  readonly evidence: GameObservation['evidence'];
  readonly anchor: SemanticAnchor;
  readonly metric: string;
  readonly entity?: string;
  readonly comparison: ObservationComparison;
  readonly outcome: ObservationOutcome;
  readonly actual?: MetricValue;
  readonly trace?: number;
  readonly revision?: number;
  readonly checkpoint?: string;
  readonly reason?: string;
}

export interface VerificationReport {
  readonly joint: 'primary' | 'alternative' | 'incompatible' | 'incomplete' | 'unresolved';
  readonly witnesses: readonly number[]; // 0 = primary, alternatives are one-based
  readonly counts: Readonly<Record<ObservationOutcome, number>>;
  readonly results: readonly ObservationResult[];
  readonly firstDivergence?: ObservationResult;
}

function findPoint(anchor: SemanticAnchor, points: readonly SimulationPoint[]): SimulationPoint | undefined {
  const { occurrence, ...criteria } = anchor;
  const matches = points.filter(({ anchor: actual }) =>
    Object.entries(criteria).every(([key, value]) => actual[key as keyof typeof actual] === value));
  return occurrence !== undefined ? matches[occurrence - 1] : matches.length === 1 ? matches[0] : undefined;
}

function display(value: number, format: DisplayFormat): number {
  switch (format) {
    case 'integerTruncated': return Math.trunc(value);
    case 'integerCeiling': return Math.ceil(value);
    case 'percentTruncated': return Math.trunc(value * 100);
    case 'toughnessDisplayed': return Math.round(value / 3 * 100) / 100;
  }
}

function agrees(comparison: Exclude<ObservationComparison, { kind: 'unknown' }>, actual: MetricValue): boolean {
  switch (comparison.kind) {
    case 'change': return typeof actual === 'number' && (comparison.direction === 'increase' ? actual > 0 :
      comparison.direction === 'decrease' ? actual < 0 : actual === 0);
    case 'oneOf': return typeof actual === 'number' && Number.isFinite(actual) &&
      comparison.values.includes(comparison.format ? display(actual, comparison.format) : actual);
    case 'digitPattern': {
      if (typeof actual !== 'number' || !Number.isFinite(actual) || !/^[0-9?]+$/.test(comparison.pattern) ||
          !/[0-9]/.test(comparison.pattern)) return false;
      const shown = String(display(actual, comparison.format));
      return /^\d+$/.test(shown) && shown.length === comparison.pattern.length &&
        [...comparison.pattern].every((c, i) => c === '?' || c === shown[i]);
    }
    case 'exact':
    case 'presence': return comparison.value === actual;
    case 'display': {
      const tolerance = comparison.format === 'integerTruncated' && comparison.integerTolerance === 1 ? 1 : 0;
      return typeof actual === 'number' && Math.abs(display(actual, comparison.format) - comparison.value) <= tolerance;
    }
    case 'range': return typeof actual === 'number' && comparison.min <= actual && actual <= comparison.max;
    case 'sequence': return Array.isArray(actual) && comparison.value.length === actual.length &&
      comparison.value.every((item, index) => item === actual[index]);
    case 'partialOrder': {
      if (!Array.isArray(actual)) return false;
      let offset = 0;
      for (const item of comparison.value) {
        const index = actual.indexOf(item, offset);
        if (index < 0) return false;
        offset = index + 1;
      }
      return true;
    }
  }
}

function read(point: SimulationPoint, metric: ObservationMetric): MetricValue | undefined {
  if (metric.metric === 'present' && metric.entity !== undefined && point.presentEntities !== undefined) {
    return point.presentEntities.includes(metric.entity);
  }
  return point.metrics.find(item => item.metric === metric.metric && item.entity === metric.entity)?.value;
}

function pointLocation(point: SimulationPoint) {
  return { trace: point.trace, revision: point.revision, ...(point.checkpoint ? { checkpoint: point.checkpoint } : {}) };
}

/** Alternative traces must be independently executed legal branches from the same scenario and input prefix. */
export function compareObservations(observations: readonly GameObservation[], points: readonly SimulationPoint[],
  alternatives: readonly (readonly SimulationPoint[])[] = [], {
    searchIncomplete = false, primaryIsPrefix = false, interruptionPts = Infinity, alternativeInterruptionPts = [],
  }: { searchIncomplete?: boolean; primaryIsPrefix?: boolean; sharedPrefixThrough?: number; interruptionPts?: number; alternativeInterruptionPts?: readonly (number | undefined)[] } = {}): VerificationReport {
  const results: ObservationResult[] = [];
  const counts = Object.fromEntries(outcomes.map(outcome => [outcome, 0])) as Record<ObservationOutcome, number>;
  const paths = [points, ...alternatives];
  const limits = [interruptionPts, ...alternativeInterruptionPts];
  let candidates = paths.map((_, index) => index);
  // A missing projection cannot witness a reading, but cannot disprove it either.
  let possible = candidates;
  for (const observation of observations.toSorted((left, right) => left.evidence.pts - right.evidence.pts)) {
    const { pts } = observation.evidence;
    const locations = paths.map((path, index) => pts < (limits[index] ?? Infinity)
      ? findPoint(observation.anchor, path) : undefined);
    for (const metric of observation.observations) {
      const { comparison } = metric;
      const base = { id: observation.id, evidence: observation.evidence, anchor: observation.anchor, ...metric };
      let result: ObservationResult;
      if (comparison.kind === 'unknown') {
        result = { ...base, outcome: 'insufficientEvidence', reason: comparison.reason };
      } else {
        // Once the intersection is empty, subsequent results are local diagnostics only.
        const local = candidates.length === 0;
        const indices = local ? paths.map((_, index) => index) : candidates;
        const available = paths.flatMap((_, index) => {
          const point = locations[index];
          const actual = point && read(point, metric);
          if (point && comparison.kind === 'change') {
            const path = paths[index]!;
            const before = findPoint(comparison.from, path);
            const start = before && read(before, metric);
            if (!before || path.indexOf(before) >= path.indexOf(point) ||
                typeof start !== 'number' || typeof actual !== 'number') return [];
            return [{ index, point, actual: actual - start }];
          }
          return point && actual !== undefined ? [{ index, point, actual }] : [];
        });
        const contradicted = new Set(available.filter(({ actual }) => !agrees(comparison, actual)).map(({ index }) => index));
        const prefixOnly = primaryIsPrefix && alternatives.length > 0 && !locations[0];
        possible = possible.filter(index => !contradicted.has(index) && !(prefixOnly && index === 0));
        const eligible = new Set(indices);
        const readings = available.filter(({ index }) => eligible.has(index));
        const matches = readings.filter(({ actual }) => agrees(comparison, actual));
        if (!local) candidates = matches.map(({ index }) => index);
        const hit = matches[0];
        if (hit) {
          result = { ...base, ...pointLocation(hit.point), actual: hit.actual,
            outcome: hit.index === 0 ? 'matched' : local ? 'localRandomMatch' : 'compatibleRandomBranch',
            ...(local ? { reason: '仅单项相容，前缀无共同见证。' } : {}) };
        } else if (readings.length && (readings.length === indices.length ||
          (indices[0] === 0 && prefixOnly && readings.length === indices.length - 1))) {
          const first = readings[0]!;
          result = { ...base, ...pointLocation(first.point), actual: first.actual, outcome: 'mismatched',
            reason: '已检查的候选均不满足此项约束。' };
        } else {
          result = indices.some(i => !locations[i])
            ? { ...base, outcome: 'unaligned', reason: '缺少唯一的语义检查点' }
            : { ...base, outcome: 'unsupportedMetric', reason: '该检查点未投影此读数' };
        }
      }
      counts[result.outcome]++;
      results.push(result);
    }
  }
  const firstDivergence = results.filter(({ outcome }) => outcome === 'mismatched')
    .toSorted((left, right) => left.trace! - right.trace! || left.evidence.pts - right.evidence.pts)[0];
  const known = results.length > counts.insufficientEvidence;
  const joint = !known ? 'unresolved' : candidates.length ? (candidates[0] === 0 ? 'primary' : 'alternative')
    : searchIncomplete ? 'incomplete' : possible.length ? 'unresolved' : 'incompatible';
  return { joint, witnesses: known ? candidates : [], results, counts, ...(firstDivergence ? { firstDivergence } : {}) };
}

function snapshotMetrics(snapshot: BattleSnapshot): SimulationPoint['metrics'] {
  return [
    { metric: 'skillPoints', value: snapshot.points },
    { metric: 'cumulativeAV', value: snapshot.av },
    { metric: 'cycle', value: snapshot.cycle },
    { metric: 'actionOrder', value: snapshot.queue.map(({ entity }) => entity) },
    ...Object.entries(snapshot.fieldResources ?? {}).map(([key, value]) => ({ metric: `fieldResource:${key}`, value })),
    ...snapshot.queue.map(({ entity, remainingAV }) => ({ metric: 'remainingAV', entity, value: remainingAV })),
    ...snapshot.entities.flatMap(({ definition: { id: entity }, hp, maxHp, energy, toughness, weaknessBroken, extraToughness, counters }) => [
      { metric: 'hp', entity, value: hp },
      { metric: 'maxHp', entity, value: maxHp },
      { metric: 'effectiveShield', entity, value: effectiveShield(snapshot.modifiers, entity) },
      { metric: 'hpRatio', entity, value: hp / maxHp },
      { metric: 'energy', entity, value: energy },
      { metric: 'toughness', entity, value: toughness },
      { metric: 'weaknessBroken', entity, value: weaknessBroken ?? false },
      ...(extraToughness ? [{ metric: 'extraToughness', entity, value: extraToughness.remaining }] : []),
      ...Object.entries(counters).map(([key, value]) => ({ metric: `counter:${key}`, entity, value })),
    ]),
    ...snapshot.modifiers.filter(({ visible }) => visible !== false).flatMap(({ key, holder, stacks, hpShield }) => [
      { metric: `effect:${key}`, entity: holder, value: stacks ?? 1 },
      ...(hpShield === undefined ? [] : [{ metric: `hpShield:${key}`, entity: holder, value: hpShield }]),
    ]),
  ];
}

const checkpointBoundaries: Readonly<Partial<Record<string, VerificationBoundary>>> = {
  opening: 'openingComplete', action: 'actionCompleted', turnEnd: 'turnEnded',
};

const encounterBoundaries = new Set<string>(['waveStarted', 'waveCleared', 'phaseStarted', 'scenarioCompleted']);

function encounterPosition(detail: unknown): { wave?: number; phase?: number } {
  if (detail === null || typeof detail !== 'object') return {};
  const wave = 'wave' in detail ? detail.wave : undefined;
  const phase = 'phase' in detail ? detail.phase : undefined;
  return {
    ...(typeof wave === 'number' && Number.isSafeInteger(wave) && wave > 0 ? { wave } : {}),
    ...(typeof phase === 'number' && Number.isSafeInteger(phase) && phase > 0 ? { phase } : {}),
  };
}

export function projectSimulationPoints(battle: BattleRuntime): readonly SimulationPoint[] {
  const points: SimulationPoint[] = [];
  const history = battle.history();
  const live = battle.snapshot();
  const actionRows = new Map(battle.actionHistory().map(row => [row.id, row]));
  const attackDamage = new Map<string, { total: number; last: number; hits: number }>();
  const actionDamageToDate = new Map<string, number>();
  const waveActionDamage = new Map<string, number>();
  const damageSinceInput = new Map<string, number>();
  let wave = 1;
  let phase: number | undefined;
  for (const event of history) {
    let boundary: VerificationBoundary | undefined;
    let snapshot: BattleSnapshot | undefined;
    let checkpoint: string | undefined;
    let trace = event.sequence;
    let windowKind: InputWindow['kind'] | undefined;
    let windowOrigin: InputWindow['origin'] | undefined;
    let damageActor: string | undefined;
    let target: string | undefined;
    let targetHpDepleted: boolean | undefined;
    const { actor, skill, requestKind, action, attack } = event.context;
    const metrics: SimulationPoint['metrics'][number][] = [];
    const actionDamage = actionDamageEntry(event);
    if (action !== undefined && actionDamage) {
      for (const totals of [actionDamageToDate, waveActionDamage, damageSinceInput]) {
        totals.set(action, (totals.get(action) ?? 0) + actionDamage.amount);
      }
    }
    if (event.kind === 'checkpoint') {
      const recorded = battle.checkpoint(event.cause);
      if (recorded !== undefined) {
        boundary = checkpointBoundaries[recorded.boundary];
        snapshot = recorded.snapshot;
        checkpoint = recorded.id;
        const row = actionRows.get(recorded.action);
        if (row) {
          const enemies = new Set(snapshot.entities.filter(({ definition }) => definition.team === 'enemy')
            .map(({ definition }) => definition.id));
          const enemyDamage = row.targets.reduce((total, { entity, damage }) => total + (enemies.has(entity) ? damage : 0), 0);
          metrics.push({ metric: 'actionDamage', value: row.damage }, { metric: 'enemyActionDamage', value: enemyDamage });
          if (action !== undefined) metrics.push({ metric: 'waveActionDamage', value: waveActionDamage.get(action) ?? 0 });
        }
      }
    } else if (event.kind === 'window') {
      boundary = 'inputOpened';
      const window = event.detail as InputWindow;
      ({ kind: windowKind, origin: windowOrigin } = window);
      const recorded = battle.checkpoint(`checkpoint:${window.id}`);
      if (recorded !== undefined && recorded.snapshot.revision === event.revision) {
        snapshot = recorded.snapshot;
        checkpoint = recorded.id;
      } else if (live.window?.id === event.cause && live.revision === event.revision) snapshot = live;
      if (action !== undefined) {
        metrics.push({ metric: 'actionDamageToDate', value: actionDamageToDate.get(action) ?? 0 });
        metrics.push({ metric: 'waveActionDamage', value: waveActionDamage.get(action) ?? 0 });
        if (windowKind !== 'decision') {
          metrics.push({ metric: 'damageSinceActionInput', value: damageSinceInput.get(action) ?? 0 });
          damageSinceInput.delete(action);
        }
      }
    } else if (event.kind === 'damage') {
      boundary = 'hit';
      if (action !== undefined) metrics.push({ metric: 'actionDamageToDate', value: actionDamageToDate.get(action) ?? 0 });
      const damage = event.detail as BattleDamageTrace;
      target = damage.target;
      damageActor = damage.actor;
      targetHpDepleted = damage.hpBefore > 0 && damage.hpAfter === 0;
      metrics.push({ metric: 'hitDamage', entity: target, value: (damage.creditedDamage ?? damage.result.damage) },
        { metric: 'shieldAbsorbed', entity: target, value: damage.shieldAbsorbed ?? 0 },
        { metric: 'hp', entity: target, value: damage.hpAfter }, { metric: 'toughness', entity: target, value: damage.toughnessAfter });
      if (damage.kind === 'super-break') metrics.push(
        { metric: 'conversion', entity: target, value: damage.conversion },
        { metric: 'conversionProvider', entity: target, value: damage.provider },
        { metric: 'eligibleToughness', entity: target, value: damage.result.eligibleToughnessReduction });
      if (damage.kind === 'regular' || damage.kind === 'elation') metrics.push(
        { metric: 'potentialToughness', entity: target, value: damage.toughness.potential },
        { metric: 'appliedToughness', entity: target, value: damage.toughness.applied + damage.toughness.extraApplied });
      if (damage.kind !== 'break') {
        const previous = attackDamage.get(damage.attack);
        const last = (damage.creditedDamage ?? damage.result.damage);
        attackDamage.set(damage.attack, { total: (previous?.total ?? 0) + last, last, hits: (previous?.hits ?? 0) + 1 });
      }
    } else if (event.kind === 'event' && (event.label === 'fixedDamage' || event.label === 'healed')) {
      const fact = event.detail as Fact;
      if (fact.hp && fact.target !== undefined && fact.amount !== undefined) {
        boundary = event.label === 'fixedDamage' ? 'fixedDamage' : 'heal';
        target = fact.target;
        damageActor = fact.actor;
        metrics.push({ metric: 'hp', entity: target, value: fact.hp.after });
        if (boundary === 'heal') {
          metrics.push({ metric: 'healing', entity: target, value: fact.amount });
        } else {
          metrics.push({ metric: 'hitDamage', entity: target, value: fact.amount },
            { metric: 'shieldAbsorbed', entity: target, value: fact.hp.absorbed ?? 0 });
        }
      }
    } else if (event.kind === 'event' && attack !== undefined && (event.detail as { kind?: string }).kind === 'attackEnded') {
      boundary = 'attackCompleted';
      // System opening attacks have no action owner in the enclosing context.
      if (!actor) damageActor = (event.detail as Fact).actor;
      const result = attackDamage.get(attack);
      if (result) metrics.push(
        { metric: 'attackDamage', value: result.total }, { metric: 'lastHitDamage', value: result.last },
        { metric: 'hitCount', value: result.hits },
      );
      attackDamage.delete(attack);
    } else if (encounterBoundaries.has(event.kind) || event.kind === 'victory') {
      boundary = event.kind === 'victory' ? 'scenarioCompleted' : event.kind as VerificationBoundary;
      if (boundary === 'waveStarted') waveActionDamage.clear();
      const position = encounterPosition(event.detail);
      wave = position.wave ?? wave;
      phase = position.phase ?? (boundary === 'waveStarted' ? undefined : phase);
      const recorded = action === undefined ? undefined : battle.checkpoint(`checkpoint:${action}`);
      if (recorded) {
        snapshot = recorded.snapshot;
        checkpoint = recorded.id;
        trace = recorded.trace;
      }
    }
    if (boundary === undefined) continue;
    const row = action === undefined ? undefined : actionRows.get(action);
    const resolvedActor = damageActor ?? actor ?? row?.context.actor;
    const resolvedSkill = skill ?? row?.context.skill;
    if (snapshot) metrics.push(...snapshotMetrics(snapshot));
    metrics.push({ metric: 'wave', value: wave }, ...(phase !== undefined ? [{ metric: 'phase', value: phase }] : []));
    points.push({
      anchor: { wave, boundary, label: event.label, ...(phase !== undefined ? { phase } : {}),
        ...(target !== undefined ? { target } : {}),
        ...(targetHpDepleted !== undefined ? { targetHpDepleted } : {}),
        ...(resolvedActor !== undefined ? { actor: resolvedActor } : {}), ...(resolvedSkill !== undefined ? { skill: resolvedSkill } : {}),
        ...(requestKind !== undefined ? { requestKind } : {}), ...(windowKind !== undefined ? { windowKind } : {}),
        ...(windowOrigin !== undefined ? { windowOrigin } : {}) },
      trace, revision: snapshot?.revision ?? event.revision, ...(checkpoint === undefined ? {} : { checkpoint }), metrics,
      ...(snapshot ? { presentEntities: snapshot.entities.filter(isPresent)
        .map(({ definition }) => definition.id) } : {}),
    });
  }
  return points;
}
