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

it('两波功能回放从输入重建全部事件，独立录像核对开场并保留未覆盖项', () => {
  const run = (...args: string[]) => spawnSync(process.execPath,
    ['scripts/verify-scenario.mjs', 'break-moc', '--json', ...args], { encoding: 'utf8' });
  const result = run('--functional');
  expect(result.status, result.stderr || result.stdout).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report).toMatchObject({ coverage: 'functional', wave: 2, status: 'victory', deterministic: true });
  expect(report.providers.sort()).toEqual(['dahlia', 'firefly', 'fugue', 'harmony-trailblazer']);
  const strict = run('--strict');
  expect(strict.status, strict.stderr).toBe(2);
  const video = JSON.parse(strict.stdout);
  expect(video).toMatchObject({
    mode: 'observed', counts: { matched: 16, mismatched: 0 },
    nextWindow: { kind: 'decision', label: '谁在害怕康士坦丝？ · 1' },
  });
  expect(video.results).toContainEqual(expect.objectContaining({
    id: 'impact-total', outcome: 'matched', actual: expect.closeTo(378407.314865, 4),
  }));
}, 30000);

it('录像秘技按顺序参与输入身份，默认场景拒绝导入录像回放', () => {
  const sequence = ['harmony-trailblazer', 'fugue', 'dahlia', 'firefly'];
  const create = (actors: string[]) => createScenarioDefinition('break-moc', { opening: {
    techniques: actors.map(actor => ({ actor })), initiation: { kind: 'technique', actor: 'firefly' },
  } });
  const battle = new BattleRuntime(create(sequence), { mode: 'observed' });
  let snapshot = battle.advance();
  for (let i = 0; i < 2; i++) {
    expect(snapshot.window?.label).toContain('暴击');
    battle.submit(snapshot.window!.id, 'no');
    snapshot = battle.advance();
  }
  const replay = battle.exportReplay();
  expect(BattleRuntime.replay(create([...sequence]), replay).history()).toEqual(battle.history());
  expect(() => BattleRuntime.replay(createScenarioDefinition('break-moc'), replay)).toThrow();
  expect(() => BattleRuntime.replay(create([...sequence.slice(0, 3).reverse(), 'firefly']), replay)).toThrow();
  expect(() => create(['firefly', 'firefly'])).toThrow('重复秘技');
});

it('同一候选跨波重放，忘归人转化击杀狮鹫并保留后续行动读数', () => {
  const result = spawnSync(process.execPath, ['scenarios/break-moc/diagnose-opening.mjs'], { encoding: 'utf8' });
  expect(result.status, result.stderr).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report).toMatchObject({
    deterministic: true, wave: 2, lethal: 'fugue-talent', joint: 'alternative',
    cycle: 2, status: 'victory', inputs: 383,
    counts: { mismatched: 0, localRandomMatch: 0, unsupportedMetric: 0, unaligned: 0 },
    replayCounts: { matched: 98, insufficientEvidence: 1 }, strictCounts: { matched: 97, mismatched: 1 },
  });
  expect(report.differences.map((d: { id: string }) => d.id)).toEqual(['total-190.9']);
  expect(report.counts.compatibleRandomBranch).toBe(82);
}, 60000);
