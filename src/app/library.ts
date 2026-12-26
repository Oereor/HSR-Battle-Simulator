import { importLocal, parseBuild } from '../battle/import-local.js';
import type { NormalizedCharacterBuild } from '../battle/build-contract.js';
import type { BattleConfiguration } from '../battle/assemble.js';
import { configText as m } from './phase4-messages.js';

export interface LibraryEntry { readonly build: NormalizedCharacterBuild; readonly worldLevel?: number }
export interface ConfigurationDraft {
  readonly party: readonly { readonly key: string; readonly slot: number }[];
  readonly stage: number;
  readonly opening: NonNullable<BattleConfiguration['opening']>;
  readonly seed: number;
  readonly worldLevel?: number;
  readonly activity?: NonNullable<BattleConfiguration['activity']>;
  readonly quadrant?: number;
}
export interface LibraryState { readonly schema: 1; readonly entries: readonly LibraryEntry[]; readonly draft: ConfigurationDraft }
export const emptyDraft = (): ConfigurationDraft => ({ party: [], stage: 30127122, opening: { techniques: [], initiation: { kind: 'entry' } }, seed: 1 });
export const emptyLibrary = (): LibraryState => ({ schema: 1, entries: [], draft: emptyDraft() });

/** Projection deliberately drops filenames, account fields and unselected raw payloads. */
export function importLibrary(raw: unknown, createId: () => string = () => crypto.randomUUID()): { entries: LibraryEntry[]; errors: string[] } {
  const result = importLocal(raw);
  if (!result.ok) throw new Error(result.diagnostics.map(d => d.reason + ' · ' + d.path).join('\n'));
  const entries: LibraryEntry[] = [];
  const errors: string[] = [];
  result.value.entries.forEach((entry, index) => {
    if (!entry.ok) errors.push(`${index + 1} · ${entry.diagnostics.map(d => d.reason + ' · ' + d.path).join('\n')}`);
    else entries.push({ build: { ...entry.value, key: 'member-' + createId() },
      ...(result.value.worldLevel === undefined ? {} : { worldLevel: result.value.worldLevel }) });
  });
  return { entries, errors };
}

export function validateLibrary(raw: unknown): LibraryState {
  if (!raw || typeof raw !== 'object' || !('schema' in raw) || raw.schema !== 1 || !('entries' in raw) ||
      !Array.isArray(raw.entries) || !('draft' in raw) || !raw.draft || typeof raw.draft !== 'object') throw new Error(m.storageInvalid);
  const entries = raw.entries.map((entry: unknown): LibraryEntry => {
    if (!entry || typeof entry !== 'object' || !('build' in entry)) throw new Error(m.storageInvalid);
    const parsed = parseBuild(entry.build);
    if (!parsed.ok) throw new Error(m.storageInvalid);
    const world = 'worldLevel' in entry ? entry.worldLevel : undefined;
    if (world !== undefined && (typeof world !== 'number' || !Number.isInteger(world) || world < 0 || world > 6)) throw new Error(m.storageInvalid);
    return { build: parsed.value, ...(world === undefined ? {} : { worldLevel: world }) };
  });
  if (new Set(entries.map(e => e.build.key)).size !== entries.length) throw new Error(m.storageInvalid);
  const draft = raw.draft as Record<string, unknown>;
  if (!Array.isArray(draft.party) || draft.party.length > 4 || typeof draft.stage !== 'number' || !Number.isInteger(draft.stage) ||
      typeof draft.seed !== 'number' || !Number.isSafeInteger(draft.seed) || draft.seed < 0 || draft.seed > 0xffffffff) throw new Error(m.storageInvalid);
  const party = draft.party.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || !('key' in entry) || typeof entry.key !== 'string' ||
        !entries.some(e => e.build.key === entry.key) || !('slot' in entry) || typeof entry.slot !== 'number' ||
        !Number.isInteger(entry.slot) || entry.slot < 1 || entry.slot > 4) throw new Error(m.storageInvalid);
    return { key: entry.key, slot: entry.slot };
  });
  if (new Set(party.map(e => e.key)).size !== party.length || new Set(party.map(e => e.slot)).size !== party.length) throw new Error(m.storageInvalid);
  const world = draft.worldLevel;
  if (world !== undefined && (typeof world !== 'number' || !Number.isInteger(world) || world < 0 || world > 6)) throw new Error(m.storageInvalid);
  const opening = draft.opening;
  if (!opening || typeof opening !== 'object' || !('techniques' in opening) || !Array.isArray(opening.techniques) ||
      !('initiation' in opening) || !opening.initiation || typeof opening.initiation !== 'object' || !('kind' in opening.initiation)) throw new Error(m.storageInvalid);
  const techniques = opening.techniques.map((use: unknown) => {
    if (!use || typeof use !== 'object' || !('actor' in use) || typeof use.actor !== 'string' ||
        ('target' in use && typeof use.target !== 'string')) throw new Error(m.storageInvalid);
    return { actor: use.actor, ...('target' in use ? { target: use.target as string } : {}) };
  });
  const init = opening.initiation;
  if (init.kind !== 'entry' && !((init.kind === 'attack' || init.kind === 'technique') && 'actor' in init && typeof init.actor === 'string')) throw new Error(m.storageInvalid);
  const initiation = init.kind === 'entry' ? { kind: 'entry' as const } :
    { kind: init.kind as 'attack' | 'technique', actor: (init as unknown as { actor: string }).actor };
  const activity = draft.activity as { invasionLevel?: unknown; supportLevel?: unknown } | undefined;
  if (activity !== undefined && (!activity || typeof activity !== 'object' || [activity.invasionLevel, activity.supportLevel].some(v =>
    v !== undefined && v !== 1 && v !== 2 && v !== 3))) throw new Error(m.storageInvalid);
  const quadrant = draft.quadrant;
  if (quadrant !== undefined && (typeof quadrant !== 'number' || !Number.isSafeInteger(quadrant) || quadrant < 1))
    throw new Error(m.storageInvalid);
  return { schema: 1, entries, draft: { party, stage: draft.stage, seed: draft.seed, opening: { techniques, initiation },
    ...(quadrant === undefined ? {} : { quadrant }),
    ...(world === undefined ? {} : { worldLevel: world }), ...(activity ? { activity: {
      ...(activity.invasionLevel === undefined ? {} : { invasionLevel: activity.invasionLevel as 1 | 2 | 3 }),
      ...(activity.supportLevel === undefined ? {} : { supportLevel: activity.supportLevel as 1 | 2 | 3 }),
    } } : {}) } };
}

export function moveParty(party: ConfigurationDraft['party'], key: string, delta: number): ConfigurationDraft['party'] {
  const ordered = [...party].sort((a, b) => a.slot - b.slot);
  const index = ordered.findIndex(p => p.key === key);
  const other = ordered[index + delta];
  if (index < 0 || !other) return party;
  const current = ordered[index]!;
  return ordered.map(p => p.key === current.key ? { ...p, slot: other.slot } : p.key === other.key ? { ...p, slot: current.slot } : p);
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('hsr-battle-library', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('state');
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error(m.storageError));
    request.onsuccess = () => resolve(request.result);
  });
}
export async function loadLibrary(): Promise<LibraryState | undefined> {
  const db = await database();
  try {
    const value: unknown = await new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readonly');
      const request = tx.objectStore('state').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return value === undefined ? undefined : validateLibrary(value);
  } finally { db.close(); }
}
export async function saveLibrary(value: LibraryState): Promise<void> {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('state', 'readwrite');
      tx.objectStore('state').put(validateLibrary(value), 'current');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
