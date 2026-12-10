import type { BattleRuntime } from '../../src/battle/runtime.js';

export function continuePostActions(battle: BattleRuntime) {
  let snapshot = battle.advance();
  while (snapshot.window?.kind === 'postAction') {
    battle.submit(snapshot.window.id, 'continue');
    snapshot = battle.advance();
  }
  return snapshot;
}
