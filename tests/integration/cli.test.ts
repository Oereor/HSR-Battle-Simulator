import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assertDamageRequest, calculateDamage } from '../../src/index.js';

const cli = 'dist/headless/cli/damage.js';

describe('构建后的 ESM 与 CLI', () => {
  it('在独立 Node 进程中从 package exports 导入核心', () => {
    const child = spawnSync(process.execPath, [
      '--input-type=module', '--eval',
      "import { ordinaryEnemyBaseDefense } from 'hsr-battle-simulator'; console.log(ordinaryEnemyBaseDefense(110));",
    ], { encoding: 'utf8' });
    expect(child.status).toBe(0);
    expect(child.stderr).toBe('');
    expect(child.stdout.trim()).toBe('1200');
  });

  it.each([
    ['basic-damage.json', 6480],
    ['additional-damage.json', 220],
    ['bleed.json', 676],
  ])('执行 %s 并输出与公共 API 一致的完整 JSON', (name, damage) => {
    const path = `examples/${name}`;
    const input: unknown = JSON.parse(readFileSync(path, 'utf8'));
    assertDamageRequest(input);
    const child = spawnSync(process.execPath, [cli, path], { encoding: 'utf8' });
    expect(child.status).toBe(0);
    expect(child.stderr).toBe('');
    const result: unknown = JSON.parse(child.stdout);
    expect(result).toEqual(calculateDamage(input));
    expect(result).toMatchObject({ damage: expect.closeTo(damage, 12) });
  });

  it.each([
    ['{"kind":', 'Invalid JSON'],
    ['{"kind":"break"}', 'request.kind'],
    ['{"kind":"skill"}', 'request.base'],
  ])('对无效 JSON 或请求返回非零状态和可定位错误', (body, expected) => {
    const directory = mkdtempSync(join(tmpdir(), 'hsr-damage-'));
    try {
      const path = join(directory, 'request.json');
      writeFileSync(path, body);
      const child = spawnSync(process.execPath, [cli, path], { encoding: 'utf8' });
      expect(child.status).toBe(1);
      expect(child.stdout).toBe('');
      expect(child.stderr).toContain(expected);
    } finally {
      rmSync(directory, { recursive: true });
    }
  });

  it('缺少文件参数时输出用法', () => {
    const child = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
    expect(child.status).toBe(1);
    expect(child.stderr).toContain('Usage: pnpm damage <request.json>');
  });
});
