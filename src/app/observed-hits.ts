import type { PlaybackDamage } from '../battle/playback.js';

/** Group facts in trace order for display, retaining each recorded hit. */
export function groupObservedHits(hits: readonly PlaybackDamage[], keyFor: (hit: PlaybackDamage) => string | undefined) {
  const groups = new Map<string, PlaybackDamage[]>();
  for (const hit of hits) {
    const key = keyFor(hit);
    if (key === undefined) continue;
    const group = groups.get(key);
    if (group) group.push(hit);
    else groups.set(key, [hit]);
  }
  return groups;
}
