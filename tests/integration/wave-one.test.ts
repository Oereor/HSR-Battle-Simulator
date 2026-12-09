import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BattleRuntime, createWaveOneDefinition } from '../../src/index.js';
import type { BattleReplay } from '../../src/index.js';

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
    expect(() => BattleRuntime.replay(definition, { ...replay, version: replay.version.replace('wave-one-2', 'wave-one-1') }))
      .toThrow('回放场景、版本或执行范围不匹配');
    expect(restored.snapshot().entities.filter(({ definition: entity, hp }) => entity.team === 'enemy' && hp > 0)).toEqual([]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 15000);
