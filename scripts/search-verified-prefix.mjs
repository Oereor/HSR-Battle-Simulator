import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BattleRuntime, compareObservations, projectSimulationPoints } from '../dist/headless/index.js';
import { digest, read, saveCheckpoint } from './search-checkpoint.mjs';

export async function searchVerifiedPrefix({ definition, checks, stopAt, budget, key, path }) {
  assert(Number.isSafeInteger(budget) && budget > 0, '分支预算须为正整数');
  const progress = existsSync(path) ? await read(path) : {
    key, examined: 0, frontier: [[]], failures: [], matches: [],
  };
  assert.equal(progress.key, key, '场景、源码或观测已变更，请使用新的搜索文件');

  for (let trial = 0; trial < budget && progress.frontier.length; trial++) {
    const branch = progress.frontier.pop();
    const options = [];
    const battle = new BattleRuntime(definition, { mode: 'observed' });
    let state;
    let report;
    for (;;) {
      state = battle.advance();
      if (stopAt(battle)) {
        report = compareObservations(checks, projectSimulationPoints(battle));
        break;
      }
      const window = state.window;
      if (window?.kind !== 'avTie' && window?.kind !== 'decision') break;
      const selected = branch[options.length];
      if (selected === undefined) {
        for (const alternative of window.options.slice(1).reverse()) {
          progress.frontier.push([...options, alternative.id]);
        }
      }
      const id = selected ?? window.options[0].id;
      battle.submit(window.id, id);
      options.push(id);
    }
    const match = report?.witnesses.includes(0) === true;
    const replay = battle.exportReplay();
    const actual = report?.results.map(row => [row.metric, row.actual ?? null, row.outcome]) ?? [];
    const result = { choices: options, actual, end: state.window?.label ?? state.status };
    if (match) progress.matches.push({ ...result, replay });
    else progress.failures.push(result);
    const comparable = report?.counts.matched ?? 0;
    const difference = report?.results.reduce((sum, row) =>
      typeof row.actual === 'number' && typeof row.comparison.value === 'number'
        ? sum + Math.abs(row.actual - row.comparison.value) : sum, 0) ?? 0;
    if (!progress.best || comparable > progress.best.comparable ||
        (comparable === progress.best.comparable && difference < progress.best.difference)) {
      const restored = BattleRuntime.replay(definition, replay);
      assert.equal(digest(restored.history()), digest(battle.history()), '前缀 Replay 历史已变更');
      progress.best = { ...result, comparable, difference, replay };
    }
    progress.examined++;
    await saveCheckpoint(path, progress);
  }
  return progress;
}
