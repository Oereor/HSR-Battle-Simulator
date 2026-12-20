import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assemble, exportPortableReplay, restorePortableReplay, restorePortableReplayAsync, parsePortableReplay,
  portableReplayLimits, acceptancePreset, type BattleSession, type PortableReplay } from '../../src/index.js';
import skills from '../../src/battle/data/player-skills.json' with { type: 'json' };
import { completeAcceptanceSession } from '../fixtures/complete-acceptance-session.js';
import { assembleBattle } from '../../src/battle/assemble.js';
import { formatOperationAxis } from '../../src/battle/operation-axis.js';

function create(stage = 30127122): BattleSession {
  const form = skills.forms['1306/1'];
  const traces = form.skills.flatMap(skill => skill.point ? [{ pointId: skill.point, rawLevel: 1 }] : []);
  const result = assemble({ stage, seed: 42, worldLevel: 6, party: [{ slot: 3, build: {
    key: 'synthetic-member-1', avatarId: 1306, form: 1, level: 80, promotion: 6,
    eidolon: 0, exRankIds: [], relics: [], traces,
  } }] });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function drive(session: BattleSession, inputs: number) {
  const runtime = session.runtime;
  let snapshot = runtime.advance();
  for (let i = 0; i < inputs && snapshot.status === 'waiting'; i++) {
    const window = snapshot.window!;
    runtime.submit(window.id, window.options[0]!.id);
    snapshot = runtime.advance();
  }
  return exportPortableReplay(session);
}

describe('portable seeded Replay 4', () => {
  it('strictly restores the Phase 4 engine identity using its original rules', () => {
    const config = create().configuration;
    const legacy = assembleBattle(config, undefined, 'endgame-node-1');
    if (!legacy.ok) throw new Error('Legacy fixture did not assemble');
    const pack = drive(legacy.value, 4);
    expect(pack.identity.engine).toMatch(/^endgame-node-1\//);
    expect(create().identity.engine).toMatch(/^endgame-node-2\//);
    const restored = restorePortableReplay(pack);
    expect(restored.definition.legacyInactiveEntanglementRefresh).toBe(true);
    expect(exportPortableReplay(restored)).toEqual(pack);
  });

  it('starts and verifies portable configurations through the formal CLI', () => {
    const directory = mkdtempSync(join(tmpdir(), 'hsr-portable-'));
    try {
      const filename = join(directory, 'configuration.json');
      const replayFile = join(directory, 'replay.json');
      writeFileSync(filename, JSON.stringify(create().configuration));
      const started = spawnSync(process.execPath, ['dist/headless/cli/battle.js', 'start', filename], { encoding: 'utf8' });
      expect(started.stderr).toBe('');
      expect(started.status).toBe(0);
      const pack = parsePortableReplay(started.stdout);
      expect(pack.end.endStatus).toBe(create().runtime.advance().status);
      writeFileSync(replayFile, started.stdout);
      const verified = spawnSync(process.execPath, ['dist/headless/cli/battle.js', 'verify', replayFile], { encoding: 'utf8' });
      expect(verified.stderr).toBe('');
      expect(verified.status).toBe(0);
      expect(JSON.parse(verified.stdout)).toMatchObject({ verified: true, replay: { schema: 4 } });
      writeFileSync(filename, '{}');
      const invalid = spawnSync(process.execPath, ['dist/headless/cli/battle.js', 'start', filename], { encoding: 'utf8' });
      expect(invalid.status).toBe(1);
      expect(invalid.stdout).toBe('');
      expect(invalid.stderr).toContain('UNKNOWN_STAGE');
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }, 30_000);

  it('reconstructs a complete modern two-wave victory in a fresh process', () => {
    const session = completeAcceptanceSession('break-moc');
    const pack = exportPortableReplay(session);
    expect(pack.goal).toMatchObject({ status: 'won', wavesCleared: 2 });
    const child = spawnSync(process.execPath, ['--input-type=module', '--eval', `
      import { readFileSync } from 'node:fs';
      import { restorePortableReplay, exportPortableReplay } from 'hsr-battle-simulator';
      process.stdout.write(JSON.stringify(exportPortableReplay(restorePortableReplay(JSON.parse(readFileSync(0, 'utf8'))))));
    `], { input: JSON.stringify(pack), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(JSON.parse(child.stdout)).toEqual(JSON.parse(JSON.stringify(pack)));
  }, 60_000);

  it('normalizes detached configuration and restores custom slots on different stages', () => {
    for (const stage of [30127121, 30127122]) {
      const session = create(stage);
      const pack = drive(session, 4);
      expect(pack.schema).toBe(4);
      expect(pack.configuration).toMatchObject({ seed: 42, tickBudget: 100_000,
        stage: { stageId: stage }, party: [{ slot: 3, build: { key: 'synthetic-member-1' } }] });
      const restored = restorePortableReplay(parsePortableReplay(JSON.stringify(pack)));
      expect(restored.runtime.snapshot()).toEqual(session.runtime.snapshot());
      expect(exportPortableReplay(restored)).toEqual(pack);
      expect(restored.runtime.history()).toEqual(session.runtime.history());
    }
  });

  it('restores the initial position and a complete defeat with deterministic evidence', () => {
    const session = create();
    expect(exportPortableReplay(restorePortableReplay(exportPortableReplay(session)))).toEqual(exportPortableReplay(session));
    const pack = drive(session, 500);
    expect(pack.goal.status).toBe('lost');
    expect(pack.random.length).toBeGreaterThan(0);
    expect(restorePortableReplay(pack).runtime.nodeResult()).toEqual(pack.goal);
  });

  it('preserves ordered ultimate intents in one window and outside a window', () => {
    for (const mode of ['same-window', 'without-window']) {
      const result = assemble(acceptancePreset('break-moc').configuration);
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      const session = result.value;
      const runtime = session.runtime;
      let snapshot = runtime.advance();
      let found = false;
      for (let i = 0; i < 100 && snapshot.window; i++) {
        const window = snapshot.window;
        if (mode === 'same-window' && window.kind === 'postAction' && runtime.ultimateOptions().length >= 2) {
          for (const option of runtime.ultimateOptions().slice(0, 2)) runtime.queueUltimate(option.actor, option.skill, window.id);
          found = true;
        } else {
          runtime.submit(window.id, window.options[0]!.id);
          if (mode === 'without-window') {
            const option = runtime.ultimateOptions()[0];
            if (option) {
              expect(runtime.snapshot().window).toBeUndefined();
              runtime.queueUltimate(option.actor, option.skill);
              found = true;
            }
          }
        }
        if (found) break;
        snapshot = runtime.advance();
      }
      expect(found).toBe(true);
      const pack = exportPortableReplay(session);
      const latest = pack.inputs.at(-1)!;
      expect(latest.kind).toBe('ultimate');
      if (mode === 'without-window') expect(latest.window).toBeUndefined();
      else {
        const previous = pack.inputs.at(-2)!;
        expect(previous.kind).toBe('ultimate');
        expect(previous.tick).toBe(latest.tick);
        expect(previous.window?.id).toBe(latest.window?.id);
      }
      const restored = restorePortableReplay(pack);
      expect(exportPortableReplay(restored)).toEqual(pack);
      const axis = formatOperationAxis(session);
      expect(formatOperationAxis(restored)).toBe(axis);
      const intents = axis.split('\n').filter(line => line.includes('排入'));
      expect(intents).toHaveLength(mode === 'same-window' ? 2 : 1);
      if (mode === 'same-window') {
        expect(intents.every(line => line.includes('行动结束窗口'))).toBe(true);
        expect(intents[0]).not.toBe(intents[1]);
      }
    }
  });

  it('rejects mismatched identities, occurrences, inputs, random evidence and final summary', () => {
    const pack = drive(create(), 5);
    const mutate = (run: (copy: PortableReplay) => void) => {
      const copy = structuredClone(pack);
      run(copy);
      return copy;
    };
    expect(() => restorePortableReplay({ ...pack, identity: { ...pack.identity, engine: 'future' } })).toThrow(/identity.engine/);
    expect(() => restorePortableReplay({ ...pack, occurrences: [] })).toThrow(/occurrences/);
    expect(() => restorePortableReplay({ ...pack, inputs: [{ ...pack.inputs[0], selected: 'not-an-option' }, ...pack.inputs.slice(1)] })).toThrow();
    expect(() => restorePortableReplay({ ...pack, random: [{ ...pack.random[0], selected: 'tampered' }, ...pack.random.slice(1)] })).toThrow(/random\[0\]/);
    expect(() => restorePortableReplay({ ...pack, summary: { version: 1, state: 'tampered' } })).toThrow(/summary.state/);
    expect(() => restorePortableReplay(mutate(copy => Object.assign(copy.end, { end: portableReplayLimits.ticks + 1 })))).toThrow(/end/);
    expect(() => restorePortableReplay({ ...pack, uid: 'private' })).toThrow(/uid/);
    expect(() => restorePortableReplay({ ...pack, end: { ...pack.end, mode: 'observed' } })).toThrow(/end.mode/);
    expect(() => restorePortableReplay({ ...pack, inputs: new Array(portableReplayLimits.inputs + 1) })).toThrow(/inputs/);
    expect(() => restorePortableReplay({ ...pack, configuration: { ...pack.configuration, worldLevel: 7 } })).toThrow(/configuration/);
    expect(() => restorePortableReplay({ ...pack, configuration: { ...pack.configuration, opening: { techniques: [], initiation: null } } })).toThrow(/configuration/);
    expect(() => restorePortableReplay({ ...pack, configuration: { ...pack.configuration, party: [{ slot: 1, build: {} }] } })).toThrow(/configuration/);
  });

  it('async reconstruction reports progress and cancellation leaves the source untouched', async () => {
    const session = create();
    const pack = drive(session, 10);
    const before = session.runtime.exportReplay();
    const progress: number[] = [];
    const result = await restorePortableReplayAsync(pack, { onProgress: tick => progress.push(tick) });
    expect(result.runtime.snapshot()).toEqual(session.runtime.snapshot());
    expect(progress.length).toBeGreaterThan(0);
    const controller = new AbortController();
    controller.abort();
    await expect(restorePortableReplayAsync(pack, { signal: controller.signal })).rejects.toThrow();
    expect(session.runtime.exportReplay()).toEqual(before);
  });

  it('independently reconstructs a custom session in a fresh Node process', () => {
    const pack = drive(create(), 3);
    const child = spawnSync(process.execPath, ['--input-type=module', '--eval', `
      import { readFileSync } from 'node:fs';
      import { parsePortableReplay, restorePortableReplay, exportPortableReplay } from 'hsr-battle-simulator';
      const session = restorePortableReplay(parsePortableReplay(readFileSync(0, 'utf8')));
      process.stdout.write(JSON.stringify(exportPortableReplay(session)));
    `], { input: JSON.stringify(pack), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
    expect(child.stderr).toBe('');
    expect(child.status).toBe(0);
    expect(JSON.parse(child.stdout)).toEqual(JSON.parse(JSON.stringify(pack)));
  });
});
