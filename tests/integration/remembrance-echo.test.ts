import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition as scene, definitionForReplay, openingPreset, scenarioTeam } from '../../src/index.js';
import { inputFingerprint } from '../../src/battle/replay-identity.js';

const id = 'remembrance-black-echo-moc';
const team = 'remembrance-moc';
const stage = 'acheron-moc';

it('combines B allies with D waves without recording constraints', () => {
  const f = scene(id);
  const d = scene(stage);
  expect(scenarioTeam(id)).toEqual(scenarioTeam(team));
  expect(f.entities.slice(0, 4)).toEqual(scene(team).entities.slice(0, 4));
  expect(f.entities.slice(4)).toEqual(d.entities.slice(4));
  expect(inputFingerprint(f.nextWaves)).toBe(inputFingerprint(d.nextWaves));
  expect(f.stopAfterPhase).toBeUndefined();
  expect(f.configuration).toEqual({ techniques: [], initiation: { kind: 'entry' } });
  expect(() => scene(id, { opening: openingPreset(stage) })).toThrow();
  expect(scene(id, { opening: openingPreset(team) }).configuration).toEqual(openingPreset(team));
});

it('isolates concurrent runtimes and rejects stale windows and foreign identities', () => {
  const d = scene(id);
  const a = new BattleRuntime(d, { mode: 'observed' });
  const b = new BattleRuntime(d, { mode: 'observed' });
  const w = a.advance().window!;
  expect(w.origin).toBe('observation');
  const before = a.exportReplay();
  expect(() => a.submit(w.id, 'invalid')).toThrow();
  expect(a.exportReplay()).toEqual(before);
  a.submit(w.id, w.options[0]!.id);
  expect(() => a.submit(w.id, w.options[0]!.id)).toThrow();
  for (const other of [team, stage]) new BattleRuntime(scene(other)).advance();
  b.advance();
  expect(b.exportReplay()).toEqual(before);
  for (const patch of [{ scenarioKey: team }, { scenario: scene(stage).id }, { version: 'stale' },
    { opening: openingPreset(team) }, { enemySteering: true }]) {
    const replay = { ...before, ...patch };
    expect(() => BattleRuntime.replay(definitionForReplay(replay), replay)).toThrow();
  }
});

it('restores the committed functional route through resummons, conquest and shared boss phases', () => {
  const replay = JSON.parse(readFileSync('scenarios/' + id + '/functional.json', 'utf8'));
  const battle = BattleRuntime.replay(scene(id), replay);
  expect(battle.snapshot()).toMatchObject({ status: 'victory', wave: 2 });
  const units = battle.snapshot().entities;
  const ids = units.map(e => e.definition.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toEqual(expect.arrayContaining(['moc/30150', 'ica:1', 'demiurge:1', 'evernight:evey:2', 'netherwing:2']));
  expect(ids.some(x => x.startsWith('conquest/'))).toBe(true);
  for (const boss of ['hearse', 'nikadory']) expect(units.find(e => e.definition.id === boss)).toMatchObject({ phase: 2, hp: 0 });
  const history = battle.history();
  expect(history.some(e => e.kind === 'event' && e.label === 'waveStarted')).toBe(true);
  expect(history.some(e => e.kind === 'event' && e.label === 'phaseStarted')).toBe(true);
  expect(history.some(e => e.kind === 'victory')).toBe(true);
  expect(battle.exportReplay()).toEqual(replay);
}, 60000);
