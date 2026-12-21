import { expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition } from '../../src/index.js';

it('captures the authoritative cycle clock in live and historical action order without changing replay identity', () => {
  const definition = createScenarioDefinition('archer-moc');
  const battle = new BattleRuntime(definition);
  const initial = battle.snapshot();
  const version = battle.exportReplay().version;
  expect(initial.actionOrder.cycleRemainingAV).toBe(150);
  const live = battle.advance();
  expect(live.actionOrder.cycleRemainingAV).toBeCloseTo(150 - live.av, 10);
  const replay = battle.exportReplay();
  expect(replay.version).toBe(version);
  const opening = battle.checkpoint('checkpoint:system:opening');
  expect(opening?.snapshot.actionOrder.cycleRemainingAV).toBe(150);
  expect(battle.exportReplay()).toEqual(replay);
});
