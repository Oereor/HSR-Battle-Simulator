import { defeatEnergy } from './energy.js';
import type { BattleDefinition } from './types.js';

// Preserve sequence order, ignore object insertion order. Executable code belongs
// to the rules version. Factories bind data captured by closures separately.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'function') return true;
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('回放输入含非有限数值');
  if (value === null || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  // Numeric dictionaries (notably Modifier.values) may legitimately use any
  // key, including "label". Only strip presentation fields on named records.
  const named = typeof record.id === 'string' || typeof record.id === 'number' ||
    typeof record.kind === 'string' || typeof record.actor === 'string';
  return Object.fromEntries(Object.keys(record).sort()
    .filter(key => !(key === 'presentation' && typeof record[key] === 'object') && !(named && (typeof record[key] === 'string' && ['name', 'description', 'label'].includes(key) ||
      ['inspection', 'presentation'].includes(key) && (typeof record[key] === 'function' || typeof record[key] === 'object'))))
    .map(key => [key, canonical(record[key])]));
}

// FNV-1a 64 for deterministic input comparison, not authentication.
export function inputFingerprint(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(canonical(value)));
  let hash = 0xcbf29ce484222325n;
  for (const byte of bytes) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash.toString(16).padStart(16, '0');
}

export function replayVersion(definition: BattleDefinition): string {
  const { points, pointLimit, worldLevel, entities, opening, profiles, fieldListeners, enemyCapacity,
    enemySteering = false, nextWaves, nodeObjective, stageTiming, nodeActionBudget, stopAfterPhase, inputKey } = definition;
  const key = inputFingerprint({ configuration: definition.configuration, scenarioKey: definition.scenarioKey,
    points, pointLimit, worldLevel, entities, opening, profiles,
    // Include the effective default listener in its original dispatch position.
    fieldListeners: [...(fieldListeners ?? []), defeatEnergy(definition.defeatBaseEnergy)],
    defeatBaseEnergy: definition.defeatBaseEnergy === 10 ? undefined : definition.defeatBaseEnergy,
    enemyCapacity, enemySteering, nextWaves, nodeObjective, stageTiming, nodeActionBudget, stopAfterPhase,
    stopAfterWave: definition.stopAfterWave, inputKey });
  return definition.version + ':stable-av-1:inputs-1-' + key;
}
