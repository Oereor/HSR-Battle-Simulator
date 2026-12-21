import { expect, it } from 'vitest';
import { play } from '../../scenarios/remembrance-black-echo-moc/functional.mjs';
import { BattleRuntime, createScenarioDefinition as scene, definitionForReplay, openingPreset, scenarioTeam } from '../../src/index.js';
import { formationOccupants } from '../../src/battle/formation.js';
import { inputFingerprint } from '../../src/battle/replay-identity.js';
import type { DamageTrace, Fact } from '../../src/battle/types.js';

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
  const a = new BattleRuntime(d);
  const b = new BattleRuntime(d);
  const w = a.advance().window!;
  const firstEveyHit = a.history().find(e => e.kind === 'damage' && e.label === '追忆，蹁跹，如雨');
  expect((firstEveyHit?.detail as DamageTrace | undefined)?.target).toBe('eater');
  expect(w.origin).toBe('naturalSkill');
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

it('round-trips a current functional route through resummons, conquest and shared boss phases', () => {
  const definition = scene(id);
  const live = new BattleRuntime(definition, { checkpoints: false });
  play(live);
  const replay = JSON.parse(JSON.stringify(live.exportReplay()));
  const battle = BattleRuntime.replay(definition, replay);
  expect(battle.snapshot()).toMatchObject({ status: 'victory', wave: 2 });
  const units = battle.snapshot().entities;
  const ids = units.map(e => e.definition.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toEqual(expect.arrayContaining(['moc/30150', 'ica:1', 'demiurge:1', 'evernight:evey:2', 'netherwing:2']));
  expect(ids.some(x => x.startsWith('conquest/'))).toBe(true);
  for (const boss of ['hearse', 'nikadory']) expect(units.find(e => e.definition.id === boss)).toMatchObject({ phase: 2, hp: 0 });
  const history = battle.history();
  expect(history.some(e => e.kind === 'event' && e.label === 'waveStarted')).toBe(true);
  const depletion = history.find(e => e.kind === 'event' && e.label === 'phaseDepleted')!;
  const queued = history.find(e => e.kind === 'event' && e.label === 'requestEnqueued' &&
    e.cause === (depletion.detail as Fact).id)!;
  const request = (queued.detail as Fact).request;
  const transition = battle.inspectionCheckpoints().find(e => e.boundary === 'phase')!;
  const previous = battle.inspectionCheckpoints().find(e => e.boundary === 'action' && e.action === depletion.context.action)!;
  const interim = battle.checkpoint(previous.id)!.snapshot;
  expect(interim.requests).toContainEqual(expect.objectContaining({ id: request, actor: 'hearse', stage: 'queued' }));
  expect(formationOccupants(interim.entities, 'enemy').find(e => e.definition.id === 'nikadory'))
    .toMatchObject({ hp: 0, lifecycle: 'limbo' });
  expect(formationOccupants(interim.entities, 'enemy').some(e => e.definition.id === 'hearse')).toBe(false);
  const recovered = battle.checkpoint(transition.id)!.snapshot;
  for (const boss of ['hearse', 'nikadory']) expect(recovered.entities.find(e => e.definition.id === boss))
    .toMatchObject({ phase: 2, lifecycle: 'alive' });
  expect(recovered.requests.some(e => e.id === request)).toBe(false);
  expect(history.filter(e => e.kind === 'requestCompleted' && e.cause === request)).toHaveLength(1);
  expect(history.some(e => e.kind === 'victory')).toBe(true);
  expect(battle.exportReplay()).toEqual(replay);
}, 120_000);
