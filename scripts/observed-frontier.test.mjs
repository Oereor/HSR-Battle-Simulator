import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { BattleRuntime } from '../dist/headless/index.js';
import { openFrontier, queueAlternatives, runFrontier, verifyRestoredSolution } from './observed-frontier.mjs';
import { digest, saveCheckpoint } from './search-checkpoint.mjs';

const definition = {
  id: 'frontier-test', version: '1', points: 0, pointLimit: 2, entities: [], profiles: [],
  opening: [{
    kind: 'choose', label: 'Small observed decision', input: 'random',
    options: () => [{ id: 'miss', label: 'Miss' }, { id: 'hit', label: 'Hit' }],
    select: id => [{ kind: 'points', amount: id === 'hit' ? 1 : 0 }],
  }],
};

function proof(battle) {
  return { replay: battle.exportReplay(), trace: digest(battle.history()), points: battle.snapshot().points };
}

function visit(data, path) {
  const battle = new BattleRuntime(definition, { mode: 'observed' });
  const window = battle.advance().window;
  assert.equal(window?.kind, 'decision');
  const ids = window.options.map(({ id }) => id);
  if (!path.length) queueAlternatives(data.frontier, [], ids);
  battle.submit(window.id, path[0] ?? ids[0]);
  if (battle.advance().points === 1) data.solution = proof(battle);
}

test('resumes a bounded frontier and validates the restored witness against a fresh replay', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hsr-frontier-'));
  try {
    const path = join(dir, 'checkpoint.json');
    const key = 'synthetic-frontier-v1';
    const first = await openFrontier(path, key);
    await assert.rejects(runFrontier(first, 0, () => assert.fail('Invalid budget ran a branch'), path), /分支预算/);
    await runFrontier(first, 1, branch => visit(first, branch), path);
    assert.equal(first.explored, 1);
    assert.deepEqual(first.frontier, [['hit']]);
    assert.equal(first.solution, undefined);
    await assert.rejects(openFrontier(path, 'different-key'), /观测已变更/);

    const resumed = await openFrontier(path, key);
    await runFrontier(resumed, 1, branch => visit(resumed, branch), path);
    const saved = await openFrontier(path, key);
    assert.equal(saved.explored, 2);
    assert.deepEqual(saved.frontier, []);
    assert.equal(saved.solution.points, 1);
    const restored = BattleRuntime.replay(definition, saved.solution.replay);
    verifyRestoredSolution(saved.solution, proof(restored));

    saved.solution.trace = 'tampered';
    await saveCheckpoint(path, saved);
    const tampered = await openFrontier(path, key);
    assert.throws(() => verifyRestoredSolution(tampered.solution, proof(restored)), /重放结果不一致/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
