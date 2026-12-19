import type { PlayerData } from '../scene-types.js';
import { pearlCaps } from './allies/pearl.js';
import type { Performer } from './elation.js';

// Character capabilities are independent of the node's Aha speed and field listeners.
const priorities: Readonly<Record<number, number>> = {
  1503: 104, 1501: 144, 1506: 999, 1511: Number.MAX_SAFE_INTEGER,
};

export function performersFor(players: readonly PlayerData[]): Performer[] {
  return players.filter(player => player.path === 'Elation').map(player => {
    const priority = priorities[player.avatarId];
    if (priority === undefined) throw new Error('缺少欢愉参演定义 ' + player.avatarId);
    return { actor: player.id, skill: 'elation', priority,
      ...(player.avatarId === 1503 ? { permanentCap: pearlCaps(player) } : {}),
      ...(player.avatarId === 1511 ? { last: true } : {}) };
  });
}
