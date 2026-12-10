import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BattleRuntime, createWaveOneDefinition } from '../../src/index.js';
import type { BattleReplay, BreakDamageTrace } from '../../src/index.js';

it('clears the first wave offline and restores it from the exported decisions', () => {
  const directory = mkdtempSync(join(tmpdir(), 'hsr-wave-one-'));
  try {
    const replayFile = join(directory, 'replay.json');
    const output = execFileSync(process.execPath, ['examples/wave-one.mjs', '--auto', '--out', replayFile], { encoding: 'utf8' });
    expect(output).toContain('waveCleared');
    const replay: BattleReplay = JSON.parse(readFileSync(replayFile, 'utf8'));
    const definition = createWaveOneDefinition();
    const restored = BattleRuntime.replay(definition, replay);
    const repeated = BattleRuntime.replay(definition, replay);
    expect(restored.exportReplay()).toEqual(replay);
    expect(restored.snapshot()).toMatchObject({ status: 'waveCleared' });
    expect(repeated.snapshot()).toEqual(restored.snapshot());
    expect(restored.history()).toContainEqual(expect.objectContaining({
      kind: 'damage', label: '量子击破', detail: expect.objectContaining({ kind: 'break' }),
    }));
    expect(repeated.history()).toEqual(restored.history());
    expect(() => BattleRuntime.replay(definition, { ...replay, version: replay.version.replace('wave-one-4', 'wave-one-3') }))
      .toThrow('回放场景、版本或执行范围不匹配');
    expect(restored.snapshot().entities.filter(({ definition: entity, hp }) => entity.team === 'enemy' && hp > 0)).toEqual([]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 15000);

it('matches the observed Archer quantum break against Moonlit Pegasus', () => {
  const definition = createWaveOneDefinition();
  const inputs: BattleReplay['inputs'] = [
    { tick: 210, kind: 'choice', window: 'window:23', selected: '402301001' },
    { tick: 211, kind: 'choice', window: 'window:25', selected: 'sparkle' },
    { tick: 241, kind: 'choice', window: 'window:33', selected: '402301002' },
    { tick: 344, kind: 'choice', window: 'window:53', selected: 'skill' },
    { tick: 345, kind: 'choice', window: 'window:55', selected: 'archer' },
    { tick: 403, kind: 'ultimate', actor: 'sparkle', skill: 'ultimate' },
    { tick: 461, kind: 'choice', window: 'window:69', selected: 'skill' },
    { tick: 462, kind: 'choice', window: 'window:71', selected: 'unicorn' },
    { tick: 517, kind: 'choice', window: 'window:86', selected: 'unicorn' },
    { tick: 565, kind: 'choice', window: 'window:99', selected: 'unicorn' },
    { tick: 619, kind: 'choice', window: 'window:112', selected: 'unicorn' },
    { tick: 667, kind: 'ultimate', actor: 'archer', skill: 'ultimate' },
    { tick: 670, kind: 'choice', window: 'window:127', selected: 'unicorn' },
    { tick: 808, kind: 'choice', window: 'window:168', selected: 'unicorn' },
  ];
  const battle = BattleRuntime.replay(definition, {
    schema: 1, scenario: definition.id, version: definition.version, mode: 'seeded', seed: 1,
    budget: 100_000, end: 967, endTrace: 525, endStatus: 'waiting', inputs,
  });
  const event = battle.history().find(({ kind, label }) => kind === 'damage' && label === '量子击破');
  expect(event?.detail).toMatchObject({ kind: 'break', actor: 'archer', target: 'unicorn', result: {
    kind: 'direct', breakEffect: 0.10368, defense: { ignore: 0.2 }, resistance: { penetration: 0.1 },
  } });
  expect(Math.trunc((event?.detail as BreakDamageTrace).result.damage)).toBe(6271);
  expect(battle.snapshot().entities.find(({ definition }) => definition.id === 'cerydra')?.energy).toBe(130);
});
