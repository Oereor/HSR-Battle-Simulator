// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { BattleController } from '../../src/app/controller.svelte.js';
import { assemble } from '../../src/battle/assemble.js';
import { acceptancePreset } from '../../src/battle/acceptance/presets.js';
import { exportPortableReplay } from '../../src/battle/portable-replay.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { battleScenarios, createScenarioDefinition } from '../../src/battle/scene.js';

function session(seed: number) {
  const result = assemble({ ...acceptancePreset('break-moc').configuration, seed });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

it('preserves a generic session seed in settings and restart', () => {
  const model = BattleController.fromSession(session(42));
  expect(model.seed).toBe(42);
  model.restart();
  expect(model.battle.exportReplay().seed).toBe(42);
  expect(model.genericSession?.configuration.seed).toBe(42);
  model.dispose();
});

it('adopts the seed and seeded mode of a portable import before restarting', async () => {
  const model = new BattleController(createScenarioDefinition('break-moc'), { mode: 'observed', seed: 3 });
  await model.loadPortable(exportPortableReplay(session(42)));
  expect(model.readOnly).toBe(true);
  expect(model.mode).toBe('seeded');
  expect(model.seed).toBe(42);
  model.restart();
  expect(model.battle.exportReplay().seed).toBe(42);
  expect(model.readOnly).toBe(false);
  model.dispose();
});

it('prevents an older async candidate from replacing a subsequent successful synchronous import', async () => {
  const model = new BattleController({ scenarios: battleScenarios, createDefinition: createScenarioDefinition });
  const older = new BattleRuntime(createScenarioDefinition('break-moc'), { seed: 7 });
  const newer = new BattleRuntime(createScenarioDefinition('archer-moc'), { seed: 9 });
  let complete!: (runtime: BattleRuntime) => void;
  const pending = new Promise<BattleRuntime>(resolve => { complete = resolve; });
  const mock = vi.spyOn(BattleRuntime, 'replayAsync').mockReturnValueOnce(pending);
  try {
    const importing = model.importReplayAsync(older.exportReplay(), []);
    expect(model.loading).toBe(true);
    model.importReplay(newer.exportReplay(), []);
    complete(older);
    await importing;
    expect(model.battle.exportReplay()).toEqual(newer.exportReplay());
    expect(model.loading).toBe(false);
  } finally {
    mock.mockRestore();
    model.dispose();
  }
});

it('identifies the observed action actor at completed action boundaries', () => {
  const model = new BattleController(createScenarioDefinition('break-moc'));
  model.advance();
  for (let i = 0; i < 8 && model.live.window; i++) {
    const input = model.live.window;
    model.submit(input.id, input.options[0]!.id);
  }
  let compared = 0;
  for (const [index, node] of model.nodes.entries()) {
    if (node.checkpoint.boundary !== 'action') continue;
    const actor = node.actions.find(action => action.id === node.checkpoint.action)?.context.actor;
    if (!actor) continue;
    model.observe(index);
    expect(model.actor, node.checkpoint.id).toBe(actor);
    compared++;
  }
  expect(compared).toBeGreaterThan(0);
  model.dispose();
});

it('uses only captured historical ultimate options and never reads future live capabilities', () => {
  const model = BattleController.fromSession(session(7));
  model.advance();
  model.observe(0);
  expect(model.checkpoint).toBeDefined();
  const mock = vi.spyOn(model.battle, 'ultimateOptions').mockImplementation(() => { throw new Error('future capability read'); });
  try {
    expect(model.ultimates).toEqual(model.snapshot.window?.ultimates ?? []);
    expect(mock).not.toHaveBeenCalled();
  } finally { mock.mockRestore(); model.dispose(); }
});
