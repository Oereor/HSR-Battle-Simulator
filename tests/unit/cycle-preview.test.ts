import { expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition } from '../../src/index.js';

it('captures the authoritative cycle clock in live and historical action order without changing replay identity', () => {
  const definition = createScenarioDefinition('archer-moc');
  const battle = new BattleRuntime(definition);
  const initial = battle.snapshot();
  expect(initial.actionOrder.cycleRemainingAV).toBe(150);
  const live = battle.advance();
  expect(live.actionOrder.cycleRemainingAV).toBeCloseTo(150 - live.av, 10);
  const replay = battle.exportReplay();
  expect(replay.version).toMatch(/:inputs-1-c418fa3e13bff030$/);
  const opening = battle.checkpoint('checkpoint:system:opening');
  expect(opening?.snapshot.actionOrder.cycleRemainingAV).toBe(150);
  expect(battle.exportReplay()).toEqual(replay);
});
