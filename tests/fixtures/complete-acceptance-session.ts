import { play as playAcheron } from '../../scenarios/acheron-moc/functional.mjs';
import { play as playBreak } from '../../scenarios/break-moc/functional.mjs';
import { assemble, type BattleSession } from '../../src/battle/assemble.js';
import { acceptancePreset } from '../../src/battle/acceptance/presets.js';

/** Drive a complete generic session through its current legal choices. */
export function completeAcceptanceSession(scenario: 'break-moc' | 'acheron-moc'): BattleSession {
  const result = assemble(acceptancePreset(scenario).configuration);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const session = result.value;
  const play = scenario === 'break-moc' ? playBreak : playAcheron;
  const state = play(session.runtime);
  if (state.status !== 'victory') throw new Error(state.diagnostic ?? `功能场景未通关：${scenario}`);
  return session;
}
