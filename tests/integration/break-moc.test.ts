import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition } from '../../src/index.js';

it('真实四人默认开场包含共舞者与虚拟条，召唤和受击不污染开场检查点', () => {
  const definition = createScenarioDefinition('break-moc');
  const battle = new BattleRuntime(definition);
  const initial = battle.advance();
  const point = 'checkpoint:' + initial.window!.id;
  const first = battle.inspectEntity('black-griffin', point);
  expect(first.entity.extraToughness?.remaining).toBeCloseTo(192);
  expect(initial.modifiers.filter(m => m.key === 'dahlia-dancer')).toHaveLength(2);
  expect(initial.modifiers.some(m => m.key === 'dahlia-zone')).toBe(false);
  expect(initial.points).toBe(3);
  for (const id of ['skill', 'black-griffin']) battle.submit(battle.advance().window!.id, id);
  let state = battle.advance();
  for (let i = 0; i < 12 && state.window?.kind !== 'skill'; i++) {
    const input = state.window!;
    battle.submit(input.id, input.options[0]!.id);
    state = battle.advance();
  }
  expect(state.diagnostic).toBeUndefined();
  const archers = state.entities.filter(e => e.definition.profile === 'black-archer');
  expect(archers).toHaveLength(2);
  expect(archers[0]?.definition.natural).toBe(false);
  expect(archers[0]?.hp).toBeCloseTo(743706.12465 * 0.7);
  expect(archers[0]?.extraToughness?.remaining).toBeCloseTo(36);
  expect(battle.inspectEntity('firefly').resources.find(r => r.id === 'rally')?.value).toBeGreaterThan(0);
  expect(battle.inspectEntity('black-griffin', point)).toEqual(first);
  expect(new BattleRuntime(definition).advance()).toEqual(initial);
});

it('两波功能回放从输入重建全部事件，录像缺失不能判成严格通过', () => {
  const run = (...args: string[]) => spawnSync(process.execPath,
    ['scripts/verify-scenario.mjs', 'break-moc', '--json', ...args], { encoding: 'utf8' });
  const result = run('--functional');
  expect(result.status, result.stderr || result.stdout).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report).toMatchObject({ coverage: 'functional', wave: 2, status: 'victory', deterministic: true });
  expect(report.providers.sort()).toEqual(['dahlia', 'firefly', 'fugue', 'harmony-trailblazer']);
  const strict = run('--strict');
  expect(strict.status).toBe(2);
  expect(JSON.parse(strict.stdout).status).toBe('unavailable');
}, 30000);
