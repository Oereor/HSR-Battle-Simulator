import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

function cli(status: number, ...args: string[]) {
  const result = spawnSync(process.execPath,
    ['scripts/verify-scenario.mjs', 'acheron-moc', '--json', ...args], { encoding: 'utf8' });
  expect(result.status, result.stderr || result.stdout).toBe(status);
  return JSON.parse(result.stdout);
}

it('completes both waves and verifies full seeded history independently of the recording', () => {
  expect(cli(0, '--functional')).toMatchObject({ wave: 2, status: 'victory', deterministic: true, video: 'synthetic' });
}, 60000);
