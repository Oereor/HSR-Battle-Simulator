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

it('两波功能回放从输入重建事件与战斗状态', () => {
  const result = spawnSync(process.execPath, ['scripts/verify-scenario.mjs', 'break-moc', '--json', '--functional'], { encoding: 'utf8' });
  expect(result.status, result.stderr || result.stdout).toBe(0);
  const report = JSON.parse(result.stdout);
  expect(report).toMatchObject({ coverage: 'functional', wave: 2, status: 'victory', deterministic: true });
  expect(report.providers.sort()).toEqual(['dahlia', 'firefly', 'fugue', 'harmony-trailblazer']);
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
