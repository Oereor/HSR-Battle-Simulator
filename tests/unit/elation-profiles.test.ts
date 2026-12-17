import { expect, it } from 'vitest';
import { composeBuild } from '../../src/battle/composition.js';
import { profileRegistry } from '../../src/battle/profiles/allies.js';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import type { PlayerData } from '../../src/battle/scene-types.js';

const players = scene.players as PlayerData[];

it.each(['silver-wolf-lv999', 'sparxie', 'pearl', 'aeon-aha'])(
  'registers the Scenario E character profile for %s', id => {
    const build = players.find(player => player.id === id)!;
    const composed = composeBuild(profileRegistry, { build, slot: 1 });
    expect(composed.entity.id).toBe(id);
    expect(composed.profiles.some(profile => profile.id === id)).toBe(true);
  },
);
