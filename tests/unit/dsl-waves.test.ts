import { describe, expect, it } from 'vitest';
import { createEntityProfile } from '../../src/battle/dsl/adapter.js';
import type { DslProfile, Immediate, Predicate, Selector, Tasks, Trigger } from '../../src/battle/dsl/ast.js';
import { identity } from '../../src/battle/dsl/context.js';
import { compileProfile } from '../../src/battle/dsl/validation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, EntityDefinition, Fact } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const self = { kind: 'self' } as const;
const targets: Selector = { kind: 'selectable', of: { kind: 'enemies' } };
const stat = { white: 100, mode: 'split', convertible: 100, converted: 0 } as const;
const ally: EntityDefinition = { id: 'pilot', profile: 'pilot', name: 'Pilot', team: 'ally', level: 1,
  initialEnergy: 100, energyMax: 100, slot: 1, stats: { hp: stat, atk: stat, def: stat, spd: stat } };
function opponent(id: string, slot: number): EntityDefinition {
  return { id, profile: 'dummy', name: id, team: 'enemy', level: 1, slot, natural: false, stats: ally.stats };
}
const charge: Predicate = { kind: 'compare', op: 'ge', left: { kind: 'counter', key: 'charge', of: self }, right: 2 };
type Application = Extract<Immediate, { kind: 'request' }>;
const request: Application = { kind: 'request', key: 'signal', action: 'extra', skill: 'echo',
  acrossWave: 'retain', phase: 'actionEnd', target: targets, fallback: 'first', eligible: charge };
const arm: Tasks = [
  { kind: 'apply', targets: self, key: 'pending' },
  { kind: 'template', id: 'deposit', args: { amount: 2 } },
];
const clear: Immediate = { kind: 'loseHp', targets: { kind: 'take', of: targets, count: 1 }, amount: 100 };

function fixture(tasks: Tasks, options: { retry?: boolean; next?: boolean; survivor?: boolean; triggers?: Trigger[] } = {}) {
  const retry: Trigger[] = options.retry ? (['entitySpawned', 'waveStarted'] as const).map(event => ({
    timing: 'sync', event, when: { kind: 'and', items: [charge, { kind: 'exists', of: targets }] },
    tasks: [request],
  })) : [];
  const profile: DslProfile = {
    id: 'pilot', dslVersion: 1, counters: { charge: 0 },
    skills: [
      { id: 'launch', name: 'Launch', category: 'basic', ability: 'launch' },
      { id: 'echo', name: 'Echo', category: 'extra', insertOnly: true, ability: 'echo', targets, energyCost: 30 },
      { id: 'pulse', name: 'Pulse', category: 'followUp', insertOnly: true, ability: 'pulse', targets },
    ],
    triggers: options.triggers ?? [],
    modifiers: { pending: { pending: true, name: 'Pending', match: 'holder', reapply: 'refresh', triggers: retry } },
    templates: { deposit: { params: ['amount'], tasks: [
      { kind: 'counter', targets: self, key: 'charge', amount: { kind: 'param', key: 'amount' } },
    ] } },
    abilities: {
      launch: { tasks },
      pulse: { tasks: [{ kind: 'points', amount: 1 }] },
      echo: { tasks: [
        { kind: 'let', key: 'spent', value: { kind: 'counter', key: 'charge', of: self } },
        { kind: 'template', id: 'deposit', args: { amount: { kind: 'sub', left: 0, right: { kind: 'local', key: 'spent' } } } },
        { kind: 'remove', targets: self, key: 'pending' },
        { kind: 'loseHp', targets: { kind: 'selected' }, amount: { kind: 'mul', left: 5, right: { kind: 'local', key: 'spent' } } },
      ] },
    },
  };
  const definition: BattleDefinition = {
    id: 'dsl-waves', version: '1', points: 0, pointLimit: 5, opening: [],
    entities: [ally, opponent('old', 1), ...(options.survivor ? [opponent('side', 2)] : [])],
    profiles: [createEntityProfile(compileProfile(profile)), { id: 'dummy', skills: [] }],
    ...(options.next && { nextWaves: [{ entities: [opponent('new', 1), opponent('other', 2)] }] }),
  };
  const battle = new BattleRuntime(definition, { seed: 72 });
  const opening = battle.advance();
  expect(opening.window?.kind, opening.diagnostic).toBe('skill');
  battle.submit(opening.window!.id, 'launch');
  const result = continuePostActions(battle);
  expect(result.status, result.diagnostic).not.toBe('blocked');
  const history = battle.history();
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(history);
  const events = (kind: Fact['kind']) => history.filter(row => row.kind === 'event' && row.label === kind)
    .map(row => row.detail as Fact);
  const queued = events('requestEnqueued').map(event => event.request);
  const started = history.filter(row => row.kind === 'requestStarted').map(row => row.cause);
  const cancelled = events('requestCancelled').map(event => event.request);
  const unit = (id: string) => result.entities.find(unit => unit.definition.id === id)!;
  expect(result.requests).toEqual([]);
  return { result, queued, started, cancelled, unit, events, history };
}

describe('DSL requests and recovery', () => {
  it.each([true, false])('rechecks eligibility and priority for simultaneous candidates (gated=%s)', gated => {
    const pulse: Application = { ...request, skill: 'pulse', key: 'reaction', action: 'followUp', priority: 'reaction',
      eligible: gated ? { kind: 'not', item: charge } : true };
    const { queued, started, cancelled, result } = fixture(arm, {
      triggers: [{ event: 'skillEnded', scope: 'actor', timing: 'sync', when: { kind: 'skill', id: 'launch' },
        tasks: [request, request, pulse] }],
    });
    expect(queued).toHaveLength(2);
    expect(started).toEqual(gated ? queued : queued.toReversed());
    expect(cancelled).toEqual([]);
    expect(result.points).toBe(1);
  });

  it('resolves an unbound random request only after new targets arrive', () => {
    const { history, events } = fixture([...arm, { kind: 'request', action: 'extra', skill: 'echo', key: 'signal',
      acrossWave: 'retain', fallback: 'random', phase: 'actionEnd' }, clear], { next: true });
    const draws = history.filter(row => row.kind === 'decision' && row.label === 'Echo');
    expect(draws).toHaveLength(1);
    expect(draws[0]!.detail).toMatchObject({ options: [{ id: 'new' }, { id: 'other' }], roll: expect.any(Number) });
    expect(events('skillStarted').find(e => e.skill === 'echo')?.target)
      .toBe((draws[0]!.detail as { selected: string }).selected);
  });

  it.each(['retain', 'cancel', 'empty'] as const)('recovers exactly once after %s with two replacements', mode => {
    const { result, started, queued, cancelled, unit, events, history } = fixture(mode === 'empty'
      ? [clear, ...arm] : [...arm, { ...request, acrossWave: mode }, clear], { retry: true, next: true });
    expect(queued).toHaveLength(mode === 'cancel' ? 2 : 1);
    expect(started).toEqual([queued.at(-1)]);
    expect(cancelled).toEqual(mode === 'cancel' ? [queued[0]] : []);
    expect(events('skillStarted').filter(e => e.skill === 'echo')).toMatchObject([{ target: 'new' }]);
    expect(events('energyChanged')).toMatchObject([{ target: 'pilot', amount: -30 }]);
    const wave = history.findIndex(row => row.kind === 'waveStarted');
    expect(wave).toBeGreaterThan(0);
    expect(history.findIndex(row => row.label === 'energyChanged')).toBeGreaterThan(wave);
    expect(history.findIndex(row => row.label === 'requestEnqueued') < wave).toBe(mode !== 'empty');
    expect(unit('pilot').energy).toBe(70);
    expect(unit('pilot').counters[identity('pilot', 'charge')]).toBe(0);
    expect(result.modifiers).toHaveLength(0);
    expect(unit('new').hp).toBe(90);
    expect(unit('other').hp).toBe(100);
    expect(events('extraTurnStarted')).toHaveLength(1);
    expect(events('extraTurnEnded')).toHaveLength(1);
  });

  it.each(['abort', 'first', 'random'] as const)('uses %s after the original target dies', fallback => {
    const { started, queued, cancelled, unit, history } = fixture([...arm, { ...request, fallback }, clear], { survivor: true });
    const abort = fallback === 'abort';
    expect(queued).toHaveLength(1);
    expect(cancelled).toEqual(abort ? queued : []);
    expect(started).toEqual(abort ? [] : queued);
    expect(unit('side').hp).toBe(abort ? 100 : 90);
    expect(unit('pilot').energy).toBe(abort ? 100 : 70);
    expect(unit('pilot').counters[identity('pilot', 'charge')]).toBe(abort ? 2 : 0);
    if (fallback === 'random') {
      const rows = history.filter(row => row.kind === 'decision' && row.label === 'Echo');
      expect(rows).toHaveLength(1);
      expect(rows[0]!.detail).not.toHaveProperty('roll');
    }
  });

  it('rechecks instance values after a later listener revokes permission', () => {
    const scene: DslProfile = {
      dslVersion: 1, id: 'pilot',
      skills: [{ id: 'launch', name: 'Launch', category: 'basic', ability: 'idle' },
        { id: 'echo', name: 'Echo', category: 'extra', ability: 'idle', insertOnly: true, targets, energyCost: 30 }],
      abilities: { idle: { tasks: [] } },
      triggers: [{ timing: 'sync', event: 'battleStarted', tasks: [{ kind: 'apply', key: 'permit', targets: self }] }],
      modifiers: { permit: { match: 'source', reapply: 'refresh', name: 'Permit', values: { allowed: 1 }, triggers: [
        { timing: 'sync', event: 'skillStarted', scope: 'actor', priority: 2, tasks: [
          { ...request, eligible: { kind: 'compare', op: 'eq', left: { kind: 'value', key: 'allowed' }, right: 1 } },
        ] },
        { timing: 'sync', event: 'skillStarted', scope: 'actor', tasks: [
          { kind: 'value', key: 'allowed', amount: 0, set: true },
        ] },
      ] } },
    };
    const battle = new BattleRuntime({ id: 'permit', version: '1', entities: [ally, opponent('old', 1)],
      opening: [], points: 0, pointLimit: 5, profiles: [createEntityProfile(compileProfile(scene)), { id: 'dummy', skills: [] }] });
    battle.submit(battle.advance().window!.id, 'launch');
    const result = continuePostActions(battle);
    expect(result.status, result.diagnostic).toBe('waiting');
    expect(result.entities[0]?.energy).toBe(100);
    expect(battle.history().filter(row => row.kind === 'requestCancelled')).toHaveLength(1);
  });

  it('releases a withdrawn key for a new attempt without paying twice', () => {
    const { started, queued, cancelled, unit } = fixture([...arm, request, { kind: 'cancel', key: request.key }, request]);
    expect(queued).toHaveLength(2);
    expect(cancelled).toEqual([queued[0]]);
    expect(started).toEqual([queued[1]]);
    expect(unit('pilot').energy).toBe(70);
  });

  it('cancels the retained attempt on final clear without spending or re-enqueuing', () => {
    const { result, queued, started, cancelled, unit } = fixture([...arm, request, clear], { retry: true });
    expect(result.status).toBe('waveCleared');
    expect(result.modifiers).toEqual([]);
    expect(queued).toHaveLength(1);
    expect(cancelled).toEqual(queued);
    expect(started).toEqual([]);
    expect(unit('pilot').energy).toBe(100);
    expect(unit('pilot').counters[identity('pilot', 'charge')]).toBe(2);
  });
});
