import type { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleSnapshot } from '../../src/battle/types.js';

export function play(battle: BattleRuntime, inspect?: (snapshot: BattleSnapshot) => void): BattleSnapshot;
