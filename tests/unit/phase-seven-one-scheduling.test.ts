import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, Effect, EntityDefinition, EntityProfile, Fact, Request, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

function unit(id: string, team: EntityDefinition['team'], slot = 1): EntityDefinition {
  const stat = (white: number) => ({ white, mode: 'split' as const, convertible: white, converted: 0 });
  return {
    id, profile: id, name: id, team, slot, natural: team === 'ally', level: 80, energyMax: 100, initialEnergy: 100,
    stats: { hp: stat(1000), def: stat(500), spd: stat(100) },
  };
}

function scenario(plan: readonly Step[], afterDamage?: EntityProfile['afterDamage'], survivor = false): BattleDefinition {
  const enemies = [unit('main', 'enemy'), ...(survivor ? [unit('side', 'enemy', 2)] : [])];
  return {
    id: 'semantics-scheduling', version: '1', opening: [], points: 0, pointLimit: 5,
    entities: [unit('ally', 'ally'), ...enemies],
    profiles: [{ id: 'ally', ...(afterDamage ? { afterDamage } : {}), skills: [
      { id: 'act', category: 'basic', name: 'Act', plan: () => plan },
      { id: 'spend', category: 'ultimate', name: 'Spend', energyCost: 100, plan: () => [] },
    ] }, ...enemies.map(({ id }) => ({ id, skills: [] }))],
  };
}

function start(definition: BattleDefinition) {
  const battle = new BattleRuntime(definition, { seed: 71 });
  battle.submit(battle.advance().window!.id, 'act');
  return battle;
}

function enqueue(request: Omit<Request, 'actor'>): Effect {
  return { kind: 'enqueue', request: { actor: 'ally', ...request } };
}

// Local characterization only. No live-game priority or lifetime is asserted.
describe('Phase 7.1 A2 scheduling characterization', () => {
  it.each([
    [false, false], [true, false], [false, true], [true, true],
  ] as const)('rechecks eligibility (reverse=%s, gated=%s)', (reverse, gated) => {
    const pair = [
      enqueue({ kind: 'followUp', label: 'reaction', priority: 'reaction', phase: 'actionEnd', steps: [],
        eligible: view => !gated || view.points > 0 }),
      enqueue({ kind: 'extra', label: 'chain', priority: 'chain', phase: 'actionEnd',
        steps: [{ kind: 'points', amount: 1 }] }),
    ];
    const definition = scenario(reverse ? pair.reverse() : pair);
    const battle = start(definition);
    const next = continuePostActions(battle);
    const history = battle.history();
    const ids = history.filter(e => e.label === 'requestEnqueued').map(e => (e.detail as Fact).request);
    const starts = history.filter(e => e.kind === 'requestStarted');
    expect(ids).toHaveLength(2);
    expect(starts.map(e => e.label)).toEqual(gated ? ['chain', 'reaction'] : ['reaction', 'chain']);
    expect(starts.map(e => e.cause)).toEqual(reverse === gated ? ids : ids.toReversed());
    expect(history.filter(e => e.kind === 'requestCancelled')).toHaveLength(0);
    expect(history.filter(e => e.label === 'extraTurnEnded')).toHaveLength(1);
    expect(next).toMatchObject({ requests: [], points: 1 });
    expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(history);
  });

  it.each([true, false])('distinguishes cancellation cleanup from skill cost (eligible=%s)', eligible => {
    const battle = start(scenario([enqueue({ kind: 'ultimate', label: 'reserved', skill: 'spend',
      phase: 'actionEnd', eligible: () => eligible, onCancel: [{ kind: 'points', amount: 1 }] })]));
    const next = continuePostActions(battle);
    expect(next.entities.find(e => e.definition.id === 'ally')?.energy).toBe(eligible ? 0 : 100);
    expect(next.points).toBe(eligible ? 0 : 1);
    expect(battle.history().filter(e => e.label === 'reserved' &&
      (e.kind === 'requestStarted' || e.kind === 'requestCompleted' || e.kind === 'requestCancelled'))
      .map(e => e.kind)).toEqual(eligible ? ['requestStarted', 'requestCompleted'] : ['requestCancelled']);
  });

  it.each([
    [true, true], [false, true], [true, false], [false, false],
  ] as const)('settles a two-hit action (early kill=%s, survivor=%s)', (early, survivor) => {
    const definition = scenario([{ kind: 'attack', attack: {
      actor: 'ally', category: 'basic', label: 'pair', element: 'quantum', hits: [
        { targets: ['main'], flat: early ? 10000 : 20, crit: false },
        { targets: ['main'], flat: 10000, crit: false },
      ],
    } }], detail => 'hit' in detail && detail.hit === 1 ? [enqueue({ kind: 'followUp', label: 'independent', steps: [] })] : [], survivor);
    const battle = start(definition);
    const next = continuePostActions(battle);
    const history = battle.history();
    const trace = history.filter(e => e.kind === 'damage' || e.kind === 'requestStarted' || e.kind === 'requestCancelled' ||
      (e.kind === 'event' && ['requestEnqueued', 'entityDied', 'attackEnded', 'actionCompleted', 'waveClearing'].includes(e.label)))
      .map(e => e.kind === 'event' ? e.label : e.kind);
    // Facts precede the diagnostic damage row for the same lethal hit.
    expect(trace).toEqual([
      ...(early ? ['entityDied', 'damage', 'requestEnqueued'] : ['damage', 'requestEnqueued', 'entityDied', 'damage']),
      'attackEnded', 'actionCompleted',
      ...(survivor ? ['requestStarted', 'actionCompleted'] : ['waveClearing', 'requestCancelled']),
    ]);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(history);
    expect(next.status).toBe(survivor ? 'waiting' : 'waveCleared');
  });
});
