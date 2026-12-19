import { isDeepStrictEqual } from 'node:util';

export function verifyFunctional(play, engine, definition, replay) {
  const battle = replay ? engine.BattleRuntime.replay(definition, replay) : new engine.BattleRuntime(definition, { seed: 1 });
  const state = replay ? battle.snapshot() : play(battle);
  const inputs = battle.exportReplay();
  const restored = engine.BattleRuntime.replay(definition, JSON.parse(JSON.stringify(inputs)));
  const checkpoints = battle.inspectionCheckpoints();
  const sameHistory = isDeepStrictEqual(restored.inspectionCheckpoints(), checkpoints) &&
    checkpoints.every(({ id }) => isDeepStrictEqual(restored.checkpoint(id), battle.checkpoint(id)));
  return { inputs, report: {
    scenario: definition.scenarioKey, ruleVersion: definition.version, status: state.status, diagnostic: state.diagnostic,
    wave: state.wave, av: state.av, inputs: inputs.inputs.length, coverage: 'functional', video: 'synthetic',
    deterministic: sameHistory && isDeepStrictEqual(restored.exportReplay(), inputs) &&
      isDeepStrictEqual(restored.history(), battle.history()) && isDeepStrictEqual(restored.snapshot(), state) &&
      isDeepStrictEqual(battle.snapshot(), state),
  } };
}
