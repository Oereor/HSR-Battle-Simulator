import { aggregateContributions, validateAggregation } from './aggregation.js';
import type {
  ContributionIdentity, EntityId, EntityStatSeed, LiveContribution, ResolvedContribution,
  StatBreakdown, StatContributionDetail, StatFrame, StatKey, StatLayer, StatRead,
  StatReading, StatSeed, StatSeedSource, StatSnapshot, StatTarget, StatView,
} from './types.js';
import {
  finite, isStatKey, isWhiteStat, requireId, requireList, requireObject, requireOption,
  StatError, validateRead, validateTarget,
} from './validation.js';

interface StatCell {
  readonly seed: StatSeed;
  readonly layers: Record<StatLayer, number> | null;
  readonly contributions: StatContributionDetail[];
}

type BattleStats = Map<EntityId, Map<StatKey, StatCell>>;

function statPath(target: StatTarget): string {
  return `stats[${JSON.stringify(target.entity)}].${target.stat}`;
}

function copySeed(seed: StatSeed, stat: StatKey, path: string): StatSeed {
  requireObject(seed, path);
  requireOption(seed.mode, ['split', 'total'], `${path}.mode`);
  if (seed.white !== undefined) {
    if (!isWhiteStat(stat)) throw new StatError(`${path}.white`, 'only HP, ATK, DEF and SPD have white values');
    if (finite(seed.white, `${path}.white`) < 0) {
      throw new StatError(`${path}.white`, 'expected a nonnegative white value');
    }
  }
  let sources: readonly StatSeedSource[] | undefined;
  if (seed.sources !== undefined) {
    requireList(seed.sources, `${path}.sources`);
    sources = Object.freeze(Array.from(seed.sources, (entry, index) => {
      const entryPath = `${path}.sources[${index}]`;
      requireObject(entry, entryPath);
      requireId(entry.source, `${entryPath}.source`);
      requireId(entry.sourceId, `${entryPath}.sourceId`);
      finite(entry.value, `${entryPath}.value`);
      if (entry.propertyType !== undefined) requireId(entry.propertyType, `${entryPath}.propertyType`);
      if (entry.bucket !== undefined) requireOption(entry.bucket, ['base', 'ratio', 'flat', 'direct'], `${entryPath}.bucket`);
      const { source, sourceId, value, propertyType, bucket } = entry;
      return Object.freeze({
        source, sourceId, value,
        ...(propertyType === undefined ? {} : { propertyType }),
        ...(bucket === undefined ? {} : { bucket }),
      });
    }));
  }
  const origin = {
    ...(seed.white === undefined ? {} : { white: seed.white }),
    ...(sources === undefined ? {} : { sources }),
  };
  return seed.mode === 'split'
    ? Object.freeze({
        mode: seed.mode, ...origin,
        ...(seed.effectiveOverride === undefined ? {} : {
          effectiveOverride: finite(seed.effectiveOverride, `${path}.effectiveOverride`),
        }),
        convertible: finite(seed.convertible, `${path}.convertible`),
        converted: finite(seed.converted, `${path}.converted`),
      })
    : Object.freeze({ mode: seed.mode, ...origin, effective: finite(seed.effective, `${path}.effective`) });
}

function initializeStats(seeds: readonly EntityStatSeed[]): BattleStats {
  requireList(seeds, 'seeds');
  const stats: BattleStats = new Map();
  for (const [index, entry] of seeds.entries()) {
    requireObject(entry, `seeds[${index}]`);
    requireId(entry.entity, `seeds[${index}].entity`);
    if (stats.has(entry.entity)) throw new StatError(`seeds[${index}].entity`, `duplicate entity ${entry.entity}`);
    requireObject(entry.stats, `seeds[${index}].stats`);
    const panel = new Map<StatKey, StatCell>();
    for (const [stat, input] of Object.entries(entry.stats)) {
      if (!isStatKey(stat)) throw new StatError(`seeds[${index}].stats.${stat}`, 'unknown stat');
      const seed = copySeed(input, stat, statPath({ entity: entry.entity, stat }));
      const layers = seed.mode === 'split' ? { convertible: seed.convertible, converted: seed.converted } : null;
      panel.set(stat, { seed, layers, contributions: [] });
    }
    stats.set(entry.entity, panel);
  }
  return stats;
}

function getCell(stats: BattleStats, target: StatTarget, context: string): StatCell {
  const cell = stats.get(target.entity)?.get(target.stat);
  if (!cell) throw new StatError(`${context} ${statPath(target)}`, 'missing stat seed');
  return cell;
}

function requireWhite(cell: StatCell, path: string): number {
  if (cell.seed.white === undefined) throw new StatError(path, 'missing white value');
  return cell.seed.white;
}

function requireLayers(cell: StatCell, path: string): Record<StatLayer, number> {
  if (!cell.layers) throw new StatError(path, 'this operation needs a split seed');
  return cell.layers;
}

function readCell(cell: StatCell, view: StatView, path: string): number {
  switch (view) {
    case 'white': return requireWhite(cell, path);
    case 'convertible':
    case 'converted': return requireLayers(cell, path)[view];
    case 'effective': {
      if (cell.seed.mode === 'total') return cell.seed.effective;
      if (cell.seed.effectiveOverride !== undefined) return cell.seed.effectiveOverride;
      const { convertible, converted } = requireLayers(cell, path);
      return finite(convertible + converted, path);
    }
  }
}

function copyIdentity(entry: ContributionIdentity): ContributionIdentity {
  const { effectId, instanceId, entity } = entry.source;
  return {
    id: entry.id,
    ...(entry.aggregation === undefined ? {} : { aggregation: Object.freeze({ ...entry.aggregation }) }),
    source: Object.freeze({ effectId, instanceId, ...(entity === undefined ? {} : { entity }) }),
    target: Object.freeze({ entity: entry.target.entity, stat: entry.target.stat }),
  };
}

function copyReading(ref: StatRead, value: number): StatReading {
  return Object.freeze({ entity: ref.entity, stat: ref.stat, view: ref.view, value });
}

function copySnapshot(snapshot: StatSnapshot, path: string): StatSnapshot {
  requireObject(snapshot, path);
  if (!Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0) {
    throw new StatError(`${path}.revision`, 'expected a nonnegative integer revision');
  }
  requireList(snapshot.reads, `${path}.reads`);
  const reads = Array.from(snapshot.reads, (ref, index) => {
    const readPath = `${path}.reads[${index}]`;
    validateRead(ref, readPath);
    return copyReading(ref, finite(ref.value, `${readPath}.value`));
  });
  return Object.freeze({ revision: snapshot.revision, reads: Object.freeze(reads) });
}

function contributionPath(entry: ContributionIdentity): string {
  return `contributions[${JSON.stringify(entry.id)}] ${statPath(entry.target)}`;
}

function validateIdentity(entry: ContributionIdentity, path: string, ids: Set<string>): void {
  requireObject(entry, path);
  requireId(entry.id, `${path}.id`);
  if (ids.has(entry.id)) throw new StatError(`${path}.id`, `duplicate contribution ${entry.id}`);
  ids.add(entry.id);
  validateTarget(entry.target, `${path}.target`);
  if (entry.aggregation !== undefined) validateAggregation(entry.aggregation, `${path}.aggregation`);
  requireObject(entry.source, `${path}.source`);
  requireId(entry.source.effectId, `${path}.source.effectId`);
  requireId(entry.source.instanceId, `${path}.source.instanceId`);
  if (entry.source.entity !== undefined) requireId(entry.source.entity, `${path}.source.entity`);
}

function inIdOrder(a: ContributionIdentity, b: ContributionIdentity): number {
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
}

function applyDetail(cell: StatCell, detail: StatContributionDetail, path: string): void {
  const layers = requireLayers(cell, path);
  layers[detail.layer] = finite(layers[detail.layer] + detail.amount, `${path}.${detail.layer}`);
  cell.contributions.push(detail);
}

interface PendingContribution {
  readonly cell: StatCell;
  readonly detail: StatContributionDetail;
  readonly path: string;
}

function applyStage(pending: readonly PendingContribution[]): void {
  if (!pending.some(({ detail }) => detail.aggregation !== undefined)) {
    for (const { cell, detail, path } of pending) applyDetail(cell, detail, path);
    return;
  }
  // Each cell represents one (entity, stat). Resolved and both live stages call this separately.
  const buckets = new Map<StatCell, Record<StatLayer, StatContributionDetail[]>>();
  for (const { cell, detail } of pending) {
    if (!detail.aggregation) continue;
    let layers = buckets.get(cell);
    if (!layers) {
      layers = { convertible: [], converted: [] };
      buckets.set(cell, layers);
    }
    layers[detail.layer].push(detail);
  }
  const suppressed = new Set<StatContributionDetail>();
  for (const layers of buckets.values()) {
    for (const group of [layers.convertible, layers.converted]) {
      if (group.length < 2) continue;
      const selected = aggregateContributions(group);
      group.forEach((detail, index) => { if (!selected[index]) suppressed.add(detail); });
    }
  }
  // Preserve the existing stable summation and explanation order across groups.
  for (const { cell, detail, path } of pending) {
    applyDetail(cell, detail.aggregation ? Object.freeze({
      ...detail, rawAmount: detail.amount, ...(suppressed.has(detail) ? { suppressed: true, amount: 0 } : {}),
    }) : detail, path);
  }
}

function resolveContribution(stats: BattleStats, entry: ResolvedContribution): PendingContribution {
  const path = contributionPath(entry);
  const cell = getCell(stats, entry.target, path);
  const value = finite(entry.value, `${path}.value`);
  const amount = entry.operation === 'add' ? value : finite(value * requireWhite(cell, path), `${path}.amount`);
  const snapshot = entry.snapshot === undefined ? {} : { snapshot: copySnapshot(entry.snapshot, `${path}.snapshot`) };
  const detail: StatContributionDetail = Object.freeze({
    ...copyIdentity(entry), ...snapshot, kind: 'resolved',
    layer: entry.layer, operation: entry.operation, value, amount,
  });
  return { cell, detail, path };
}

function applyLiveStage(stats: BattleStats, entries: readonly LiveContribution[]): void {
  const targets = new Set(entries.map(entry => {
    const path = contributionPath(entry);
    const cell = getCell(stats, entry.target, path);
    requireLayers(cell, path);
    return cell;
  }));
  const pending = entries.map(entry => {
    const { evaluate, stage } = entry;
    const path = contributionPath(entry);
    const reads = Object.freeze(Array.from(entry.reads, (ref, index) => {
      const readPath = `${path}.reads[${index}]`;
      const cell = getCell(stats, ref, readPath);
      if (ref.view === 'converted' || ref.view === 'effective') {
        if (stage === 'conversion') {
          throw new StatError(readPath, 'ordinary conversion may only read white or convertible values');
        }
        if (targets.has(cell)) {
          throw new StatError(readPath, `same-stage dependency on ${statPath(ref)}`);
        }
      }
      return copyReading(ref, readCell(cell, ref.view, `${readPath} ${statPath(ref)}`));
    }));
    const argumentsForRule = Object.freeze(reads.map(ref => ref.value));
    let output: number;
    try {
      output = evaluate(argumentsForRule);
    } catch (cause) {
      throw new StatError(path, 'live formula failed', { cause });
    }
    const detail: StatContributionDetail = Object.freeze({
      ...copyIdentity(entry), kind: 'live', stage, layer: 'converted', reads,
      amount: finite(output, `${path}.amount`),
    });
    return { cell: getCell(stats, entry.target, path), detail, path };
  });

  // Every formula in the stage reads the same pre-stage values.
  applyStage(pending);
}

export function evaluateStats(
  seeds: readonly EntityStatSeed[],
  resolved: readonly ResolvedContribution[] = [],
  live: readonly LiveContribution[] = [],
): StatFrame {
  const stats = initializeStats(seeds);
  requireList(resolved, 'resolved');
  requireList(live, 'live');
  const ids = new Set<string>();
  for (const [index, entry] of resolved.entries()) {
    const path = `resolved[${index}]`;
    validateIdentity(entry, path, ids);
    requireOption(entry.layer, ['convertible', 'converted'], `${path}.layer`);
    requireOption(entry.operation, ['add', 'whiteRatio'], `${path}.operation`);
  }
  for (const [index, entry] of live.entries()) {
    const path = `live[${index}]`;
    validateIdentity(entry, path, ids);
    requireOption(entry.stage, ['conversion', 'afterConversion'], `${path}.stage`);
    requireList(entry.reads, `${path}.reads`);
    for (const [readIndex, ref] of entry.reads.entries()) validateRead(ref, `${path}.reads[${readIndex}]`);
    if (typeof entry.evaluate !== 'function') throw new StatError(`${path}.evaluate`, 'expected a function');
  }

  applyStage(resolved.toSorted(inIdOrder).map(entry => resolveContribution(stats, entry)));
  const orderedLive = live.toSorted(inIdOrder);
  applyLiveStage(stats, orderedLive.filter(entry => entry.stage === 'conversion'));
  applyLiveStage(stats, orderedLive.filter(entry => entry.stage === 'afterConversion'));
  for (const [entity, panel] of stats) {
    for (const [stat, cell] of panel) readCell(cell, 'effective', `${statPath({ entity, stat })}.effective`);
  }

  return Object.freeze({
    read(ref: StatRead): number {
      validateRead(ref, 'read');
      return readCell(getCell(stats, ref, 'read'), ref.view, `${statPath(ref)}.${ref.view}`);
    },
    explain(ref: StatRead): StatBreakdown {
      validateRead(ref, 'explain');
      const cell = getCell(stats, ref, 'explain');
      const value = readCell(cell, ref.view, `${statPath(ref)}.${ref.view}`);
      const contributions = cell.contributions.filter(entry => ref.view === 'effective' || ref.view === entry.layer);
      return Object.freeze({
        ref: Object.freeze({ entity: ref.entity, stat: ref.stat, view: ref.view }),
        seed: cell.seed, value, contributions: Object.freeze(contributions),
      });
    },
  });
}
