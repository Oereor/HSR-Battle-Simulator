import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { read, saveCheckpoint } from './search-checkpoint.mjs';

export async function openFrontier(path, key) {
  const data = path && existsSync(path) ? await read(path) : { key, frontier: [[]], explored: 0, pruned: {}, best: 0 };
  assert.equal(data.key, key, '场景、搜索算法或观测已变更，请使用新的搜索文件');
  return data;
}

export function queueAlternatives(frontier, prefix, ids) {
  for (const id of ids.slice(1).reverse()) frontier.push([...prefix, id]);
}

export async function runFrontier(data, budget, visit, path) {
  assert(Number.isSafeInteger(budget) && budget > 0, '分支预算须为正整数');
  for (let trial = 0; trial < budget && data.frontier.length && !data.solution; trial++) {
    visit(data.frontier.pop());
    data.explored++;
    if (path && trial % 10 === 0) await saveCheckpoint(path, data);
  }
  if (path) await saveCheckpoint(path, data);
}

export function verifyRestoredSolution(saved, actual) {
  assert.deepEqual(JSON.parse(JSON.stringify(actual)), saved, '保存的见证与重放结果不一致');
}
