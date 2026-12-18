export function verifyFunctional(play, engine, definition, replay) {
  const battle = replay ? engine.BattleRuntime.replay(definition, replay) : new engine.BattleRuntime(definition, { seed: 1 });
  const state = replay ? battle.snapshot() : play(battle);
  const inputs = battle.exportReplay();
  const restored = engine.BattleRuntime.replay(definition, inputs);
  return { inputs, report: {
    scenario: definition.scenarioKey, ruleVersion: definition.version, status: state.status, diagnostic: state.diagnostic,
    wave: state.wave, av: state.av, inputs: inputs.inputs.length, coverage: 'functional', video: 'synthetic',
    deterministic: JSON.stringify(battle.history()) === JSON.stringify(restored.history()) &&
      JSON.stringify(state) === JSON.stringify(restored.snapshot()),
  } };
}
