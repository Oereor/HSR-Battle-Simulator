// Synthetic choices only. No timestamps or video observations.
export function play(battle, inspect) {
  for (let i = 0; i < 320; i++) {
    const state = battle.advance();
    inspect?.(state);
    const input = state.window;
    if (!input) return state;
    const ultimate = battle.ultimateOptions()[0];
    if (ultimate) {
      battle.queueUltimate(ultimate.actor, ultimate.skill, input.id);
      continue;
    }
    const ids = input.options.map(o => o.id);
    const order = ['continue', 'enhancedSkill', 'enhancedBasic', 'skill', 'basic', 'firefly', 'black-griffin', 'rocker', 'sam'];
    if (input.kind === 'skill' && state.active === 'dahlia' &&
        state.modifiers.some(m => m.key === 'dahlia-zone')) order.unshift('basic');
    if (ids.includes('sam') && state.active !== 'firefly') order.unshift(...ids.filter(id => id.startsWith('sting/')));
    battle.submit(input.id, order.find(id => ids.includes(id)) ?? ids[0]);
  }
  throw new Error('功能回放超过 320 次输入');
}

export function verify(engine, definition, replay) {
  const battle = replay ? engine.BattleRuntime.replay(definition, replay) : new engine.BattleRuntime(definition, { seed: 1 });
  const state = replay ? battle.snapshot() : play(battle);
  const inputs = battle.exportReplay();
  const restored = engine.BattleRuntime.replay(definition, inputs);
  const history = battle.history();
  const hits = history.filter(e => e.kind === 'damage').map(e => e.detail);
  const conversions = hits.filter(hit => hit.kind === 'super-break');
  const report = {
    scenario: 'break-moc', ruleVersion: definition.version, status: state.status, diagnostic: state.diagnostic,
    coverage: 'functional', video: 'synthetic', wave: state.wave, av: state.av, inputs: inputs.inputs.length,
    checkpoints: battle.inspectionCheckpoints().length, damage: hits.length, superBreak: conversions.length,
    providers: [...new Set(conversions.map(hit => hit.provider))],
    deterministic: JSON.stringify(history) === JSON.stringify(restored.history()) &&
      JSON.stringify(state) === JSON.stringify(restored.snapshot()),
  };
  return { report, inputs };
}
