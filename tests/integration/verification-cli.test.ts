import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition } from '../../src/index.js';

it('loads and re-exports a Replay from the current CLI rules', () => {
  const root = mkdtempSync(join(tmpdir(), 'hsr-cli-replay-'));
  try {
    const battle = new BattleRuntime(createScenarioDefinition('archer-moc'), { seed: 7 });
    const window = battle.advance().window!;
    battle.submit(window.id, window.options[0]!.id);
    const state = battle.advance();
    const replay = battle.exportReplay();
    const source = join(root, 'source.json');
    const exported = join(root, 'exported.json');
    writeFileSync(source, JSON.stringify(replay));
    const result = spawnSync(process.execPath, ['examples/wave-one.mjs', '--load', source, '--out', exported],
      { encoding: 'utf8', input: ':q\n' });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain(state.window!.label);
    expect(JSON.parse(readFileSync(exported, 'utf8'))).toEqual(replay);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('只导出满足全部已知观测的同一条合法回放，保护已有文件', () => {
  // Keep the real opening and its first six random choices, with one post-branch reading.
  const root = mkdtempSync(join(tmpdir(), 'hsr-witness-'));
  try {
    const scenario = 'remembrance-moc';
    const source = join('scenarios', scenario);
    const script = 'scripts/verify-scenario.mjs';
    mkdirSync(join(root, source), { recursive: true });
    mkdirSync(join(root, 'scripts/verification'), { recursive: true });
    cpSync('dist/headless', join(root, 'dist/headless'), { recursive: true });
    for (const file of [script, 'scripts/verification/verify-scenario.mjs', 'scripts/recorded-opening.mjs',
      join(source, 'video-evidence.json'), join(source, 'operations.json')]) {
      copyFileSync(file, join(root, file));
    }
    const observations = join(source, 'observations.json');
    const readings: { id: string }[] = JSON.parse(readFileSync(observations, 'utf8'));
    writeFileSync(join(root, observations), JSON.stringify(readings.filter(item => item.id === 'b-netherwing-first-explosion-total')));
    const run = (...args: string[]) => spawnSync(process.execPath, [script, scenario, '--steer-enemies', '--json', ...args],
      { cwd: root, encoding: 'utf8' });
    const witness = join(root, 'witness.json');
    const prefix = join(root, 'prefix.json');
    const missing = run('--out-witness', witness);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain('没有可导出的联合见证回放');
    expect(existsSync(witness)).toBe(false);

    const found = run('--branches', '6', '--out-witness', witness, '--out-replay', prefix);
    expect(found.status, found.stderr || found.stdout).toBe(0);
    expect(JSON.parse(found.stdout)).toMatchObject({ joint: 'alternative', witnesses: [1] });
    const replay = run('--replay', witness, '--strict', '--out-witness', join(root, 'copy.json'));
    expect(replay.status).toBe(0);
    expect(JSON.parse(replay.stdout)).toMatchObject({ joint: 'primary', counts: { matched: 1 } });
    expect(readFileSync(join(root, 'copy.json'), 'utf8')).toEqual(readFileSync(witness, 'utf8'));

    const original = readFileSync(prefix, 'utf8');
    const collision = run('--replay', witness, '--out-witness', prefix);
    expect(collision.status).toBe(1);
    expect(collision.stderr).toContain('EEXIST');
    expect(readFileSync(prefix, 'utf8')).toEqual(original);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 30_000);

it('显式提供 null Replay 不得退回自动模拟或搜索', () => {
  const root = mkdtempSync(join(tmpdir(), 'invalid-replay-'));
  try {
    const file = join(root, 'null.json');
    writeFileSync(file, 'null');
    for (const args of [['examples/wave-one.mjs', '--auto', '--load'],
      ['scripts/verify-scenario.mjs', 'acheron-moc', '--functional', '--replay'],
      ['scripts/verify-scenario.mjs', 'acheron-moc', '--replay']]) {
      const result = spawnSync(process.execPath, [...args, file], { encoding: 'utf8' });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('回放');
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
