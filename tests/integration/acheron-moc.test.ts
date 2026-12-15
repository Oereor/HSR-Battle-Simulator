import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

it('resumes a bounded observed frontier, replays the two-wave witness and rejects tampering', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hsr-search-'));
  try {
    const state = join(dir, 'frontier.json');
    const replay = join(dir, 'trace.json');
    const args = ['--resume', state];
    expect(cli(2, ...args, '--branches', '1')).toMatchObject({ explored: 1, exhaustive: false, completeWitness: false });
    const report = cli(0, ...args, '--branches', '30', '--out-witness', replay);
    expect(report).toMatchObject({ prefixMatched: true, completeWitness: true, cycles: 4, status: 'victory' });
    expect(report.frames).toContain(4128);
    expect(report.frames).toHaveLength(report.combatFrames);
    expect(report.frames).toContain(26881);
    expect(cli(0, ...args, '--strict')).toEqual(report);
    expect(cli(0, '--replay', replay).trace).toBe(report.trace);
    const saved = JSON.parse(readFileSync(state, 'utf8'));
    saved.solution.trace = 'tampered';
    writeFileSync(state, JSON.stringify(saved));
    const invalid = spawnSync(process.execPath, ['scripts/verify-scenario.mjs', 'acheron-moc', ...args]);
    expect(invalid.status).toBe(1);
  } finally {
    rmSync(dir, { recursive: true });
  }
}, 240000);
