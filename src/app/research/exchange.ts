import type { BattleReplay } from '../../battle/runtime.js';
import type { BattleCheckpoint, BattleDamageTrace, BattleSnapshot, TraceEntry } from '../../battle/types.js';
import { metrics, messages as m } from './messages.js';

export type Metric = keyof typeof metrics;

export interface Observation {
  readonly revision: number;
  readonly checkpoint?: string;
  readonly entity?: string;
  readonly sequence: number;
  readonly metric: Metric;
  readonly subject: string;
  readonly observed: number;
  readonly simulated: number;
  readonly tolerance: number;
}

export function readExchange(text: string): { replay: BattleReplay; observations: Observation[] } {
  const input: unknown = JSON.parse(text);
  if (typeof input !== 'object' || !input || Array.isArray(input)) throw new Error(m.invalidJson);
  if (!('battle' in input)) return { replay: input as BattleReplay, observations: [] };
  if (!input.battle || typeof input.battle !== 'object' || !('observations' in input) || !Array.isArray(input.observations))
    throw new Error(m.missing);
  const observations = input.observations.map((record: unknown) => {
    if (!record || typeof record !== 'object' || !('revision' in record) || !('sequence' in record) ||
      !('metric' in record) || !('subject' in record) || !('observed' in record) || !('simulated' in record) ||
      !('tolerance' in record) || typeof record.tolerance !== 'number' || !Number.isFinite(record.tolerance) || record.tolerance < 0 ||
      ('checkpoint' in record && typeof record.checkpoint !== 'string') ||
      ('entity' in record && typeof record.entity !== 'string') ||
      typeof record.metric !== 'string' || !Object.hasOwn(metrics, record.metric) ||
      typeof record.revision !== 'number' || !Number.isSafeInteger(record.revision) || record.revision < 0 ||
      typeof record.sequence !== 'number' || !Number.isSafeInteger(record.sequence) || record.sequence < 0 ||
      typeof record.subject !== 'string' || typeof record.observed !== 'number' || record.observed < 0 || !Number.isFinite(record.observed) || !Number.isFinite(record.simulated))
      throw new Error(m.invalidObservation);
    return record as Observation;
  });
  return { replay: input.battle as BattleReplay, observations };
}

export function observation(
  metric: Metric, observed: number, tolerance: number, snapshot: BattleSnapshot,
  checkpoint: BattleCheckpoint | undefined, entityId: string | undefined, event: TraceEntry | undefined,
): Observation {
  const selected = snapshot.entities.find(({ definition }) => definition.id === entityId);
  let subject: string = m.battle;
  let entity: string | undefined;
  let simulated: number | undefined;
  if (metric === 'cut') {
    if (event?.kind === 'damage') {
      const hit = event.detail as BattleDamageTrace;
      simulated = hit.creditedDamage ?? hit.result.damage;
      subject = event.label;
    }
  } else if (metric === 'av' || metric === 'points') {
    simulated = snapshot[metric];
  } else if (selected) {
    const { id, name, toughness, energyMax, energyOwner } = selected.definition;
    if (metric === 'hp') simulated = selected.hp;
    if (metric === 'toughness' && toughness) simulated = selected.toughness / 3;
    if (metric === 'energy' && energyMax && !energyOwner) simulated = selected.energy;
    entity = id;
    subject = snapshot.entities.some(({ definition }) => definition.name === name && definition.id !== id)
      ? `${name} · ${id}` : name;
  }
  if (simulated === undefined || !Number.isFinite(observed) || observed < 0) throw new Error(m.invalidReading);
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new Error(m.invalidTolerance);
  return {
    revision: metric === 'cut' && event ? event.revision : snapshot.revision,
    sequence: metric === 'cut' ? event!.sequence : checkpoint?.trace ?? event?.sequence ?? 0,
    ...(checkpoint ? { checkpoint: checkpoint.id } : {}), ...(entity ? { entity } : {}),
    subject, metric, observed, simulated, tolerance,
  };
}

export function sameReading(a: Observation, b: Observation): boolean {
  return a.sequence === b.sequence && a.revision === b.revision && a.metric === b.metric &&
    a.checkpoint === b.checkpoint && a.entity === b.entity && a.subject === b.subject;
}
