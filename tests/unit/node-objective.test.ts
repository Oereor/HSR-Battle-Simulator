import { describe, expect, it } from 'vitest';
import type { NodeObjective } from '../../src/battle/node-objective.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, EntityDefinition, Step } from '../../src/battle/types.js';

function actor(id: string, team: EntityDefinition['team']): EntityDefinition {
  const total = (effective: number) => ({ mode: 'total' as const, effective });
  return { id, name: id, profile: team, team, slot: 1, natural: team === 'ally', level: 80,
    stats: { hp: total(1000), spd: total(100) } };
}

const strike = (target: string): Step => ({ kind: 'fixedDamage', source: 'ally', target, amount: 1000 });
const completeWave: NodeObjective = { kind: 'complete-waves', waves: 1, timeLimit: { kind: 'none' } };

function scenario(opening: readonly Step[] = []): BattleDefinition {
  return { id: 'node', version: '1', entities: [actor('ally', 'ally'), actor('enemy', 'enemy')],
    opening, points: 0, pointLimit: 5, nodeObjective: completeWave,
    profiles: [{ id: 'ally', skills: [
      { id: 'wait', name: 'Wait', category: 'basic', plan: () => [] },
      { id: 'finish', name: 'Finish', category: 'basic', plan: (view) =>
        view.entities.filter(({ definition, hp }) => definition.team === 'enemy' && hp > 0)
          .map(({ definition }) => strike(definition.id)) },
    ] }, { id: 'enemy', skills: [] }],
  };
}

describe('single node objective', () => {
  it('requires every wave and reports the AV of the final settlement', () => {
    const battle = new BattleRuntime({ ...scenario([strike('enemy')]),
      nextWaves: [{ entities: [actor('second', 'enemy')] }],
      nodeObjective: { ...completeWave, waves: 2 },
    });
    expect(battle.nodeResult()).toEqual({ status: 'pending', wavesCleared: 0, cycle: 0, actionValue: 0 });
    const second = battle.advance();
    expect(second.wave).toBe(2);
    expect(battle.nodeResult()).toEqual({ status: 'pending', wavesCleared: 1, cycle: 0, actionValue: 100 });
    battle.submit(second.window!.id, 'finish');
    battle.advance();
    expect(battle.nodeResult()).toEqual({ status: 'won', wavesCleared: 2, cycle: 0, actionValue: 100 });
  });

  it('keeps clear pending while the wave-end obligation can create a new enemy', () => {
    const battle = new BattleRuntime(scenario([{
      kind: 'enqueue', request: { actor: 'ally', label: 'Reinforcement', kind: 'ability', phase: 'waveEnd',
        steps: [{ kind: 'spawn', entity: actor('reinforcement', 'enemy') }] },
    }, strike('enemy')]));
    let interim = battle.snapshot();
    while (interim.status === 'running' && !battle.history().some(({ label }) => label === 'waveClearing'))
      interim = battle.step();
    expect(interim.requests).toContainEqual(expect.objectContaining({ phase: 'waveEnd' }));
    expect(battle.nodeResult()).toMatchObject({ status: 'pending', wavesCleared: 0 });
    const next = battle.advance();
    expect(next.entities.find(({ definition }) => definition.id === 'reinforcement')).toMatchObject({ lifecycle: 'alive' });
    expect(battle.nodeResult()).toMatchObject({ status: 'pending', wavesCleared: 0 });
    battle.submit(next.window!.id, 'finish');
    battle.advance();
    expect(battle.nodeResult()).toMatchObject({ status: 'won', wavesCleared: 1 });
  });

  it('keeps Limbo pending and reports a phase research stop without a clear', () => {
    const base = scenario([strike('enemy')]);
    const battle = new BattleRuntime({ ...base, entities: [base.entities[0]!,
      { ...base.entities[1]!, phaseHp: [1000] }],
    stopAfterPhase: { wave: 1, entity: 'enemy', phase: 2 } });
    let interim = battle.snapshot();
    while (interim.status === 'running' && !interim.entities.some(({ lifecycle }) => lifecycle === 'limbo'))
      interim = battle.step();
    expect(interim.entities).toContainEqual(expect.objectContaining({ lifecycle: 'limbo' }));
    expect(battle.nodeResult()).toMatchObject({ status: 'pending', wavesCleared: 0 });
    battle.advance();
    expect(battle.nodeResult()).toMatchObject({ status: 'stopped', reason: 'research', wavesCleared: 0 });
  });

  it('stops a research preset after the required wave only once all clear obligations settle', () => {
    const battle = new BattleRuntime({ ...scenario([strike('enemy')]), stopAfterWave: 1,
      nextWaves: [{ entities: [actor('second', 'enemy')] }], nodeObjective: { ...completeWave, waves: 2 } });
    expect(battle.advance()).toMatchObject({ status: 'scenarioCompleted', wave: 1 });
    expect(battle.nodeResult()).toMatchObject({ status: 'stopped', reason: 'research', wavesCleared: 1 });
    expect(battle.snapshot().entities.some(entity => entity.definition.id === 'second')).toBe(false);
  });

  it('distinguishes defeat, game timeout, action budget and execution budget', () => {
    const defeat = new BattleRuntime(scenario([strike('ally')]));
    defeat.advance();
    expect(defeat.nodeResult()).toMatchObject({ status: 'lost', reason: 'defeat' });

    const missingTimer = { kind: 'unsupported' as const, reason: '节点时限未确认' };
    const observedDefeat = new BattleRuntime({ ...scenario([strike('ally')]), nodeObjective: missingTimer });
    observedDefeat.advance();
    expect(observedDefeat.nodeResult()).toMatchObject({ status: 'lost', reason: 'defeat' });

    const timed = new BattleRuntime({ ...scenario(),
      nodeObjective: { ...completeWave, timeLimit: { kind: 'action-value', max: 75 } },
      nodeActionBudget: 90,
    });
    expect(timed.advance()).toMatchObject({ status: 'defeat', av: 75 });
    expect(timed.nodeResult()).toMatchObject({ status: 'lost', reason: 'game-time-limit', actionValue: 75 });

    const base = { ...scenario(), nodeActionBudget: 160 };
    const budgeted = new BattleRuntime(base);
    budgeted.submit(budgeted.advance().window!.id, 'wait');
    expect(budgeted.advance()).toMatchObject({ status: 'blocked', av: 160 });
    expect(budgeted.nodeResult()).toMatchObject({ status: 'stopped', reason: 'action-budget', actionValue: 160, cycle: 1 });
    const replay = budgeted.exportReplay();
    expect(BattleRuntime.replay(base, replay).nodeResult()).toEqual(budgeted.nodeResult());
    expect(() => BattleRuntime.replay({ ...base, nodeActionBudget: 159 }, replay)).toThrow();

    const limited = new BattleRuntime(scenario(), { budget: 1 });
    limited.advance();
    expect(limited.nodeResult()).toMatchObject({ status: 'stopped', reason: 'execution-budget', actionValue: 0 });
  });

  it('settles actions exactly on a confirmed AV deadline', () => {
    const battle = new BattleRuntime({ ...scenario(),
      nodeObjective: { ...completeWave, timeLimit: { kind: 'action-value', max: 100 } },
    });
    battle.submit(battle.advance().window!.id, 'finish');
    battle.advance();
    expect(battle.nodeResult()).toMatchObject({ status: 'won', actionValue: 100 });
  });

  it('reports a caller interruption without writing it into a Replay or overriding a result', () => {
    const battle = new BattleRuntime(scenario());
    const snapshot = battle.advance();
    const replay = battle.exportReplay();
    expect(battle.nodeResult('cancelled')).toMatchObject({ status: 'stopped', reason: 'cancelled', actionValue: snapshot.av });
    expect(battle.nodeResult('external')).toMatchObject({ status: 'stopped', reason: 'external' });
    expect(battle.exportReplay()).toEqual(replay);
    battle.submit(snapshot.window!.id, 'finish');
    battle.advance();
    expect(battle.nodeResult('cancelled')).toMatchObject({ status: 'won', wavesCleared: 1 });
  });

  it('grants victory when the final clear and the party wipe settle together', () => {
    const simultaneous = scenario([{
      kind: 'batch', effects: [
        { kind: 'fixedDamage', source: 'ally', target: 'enemy', amount: 1000 },
        { kind: 'fixedDamage', source: 'enemy', target: 'ally', amount: 1000 },
      ],
    }]);
    const battle = new BattleRuntime(simultaneous);
    expect(battle.advance().status).toBe('victory');
    expect(battle.nodeResult()).toMatchObject({ status: 'won', wavesCleared: 1 });
    const unfinished = new BattleRuntime({ ...simultaneous, nodeObjective: { ...completeWave, waves: 2 },
      nextWaves: [{ entities: [actor('second', 'enemy')] }] });
    expect(unfinished.advance()).toMatchObject({ status: 'defeat', wave: 1 });
    expect(unfinished.nodeResult()).toMatchObject({ status: 'lost', reason: 'defeat' });
  });

  it('does not let a remaining allied summon prevent a full party defeat', () => {
    const battle = new BattleRuntime(scenario([
      { kind: 'spawn', entity: { ...actor('independent-summon', 'ally'), summonSource: 'ally', slot: 2 } }, strike('ally'),
    ]));
    const result = battle.advance();
    expect(result.entities.find(entity => entity.definition.id === 'independent-summon')?.lifecycle).toBe('alive');
    expect(battle.nodeResult()).toMatchObject({ status: 'lost', reason: 'defeat' });
  });

  it('reports elapsed rounds only as a statistic for the untimed MoC objective', () => {
    const battle = new BattleRuntime(scenario());
    for (let count = 0; count < 32; count++) battle.submit(battle.advance().window!.id, 'wait');
    battle.submit(battle.advance().window!.id, 'finish');
    const result = battle.advance();
    expect(result.cycle).toBeGreaterThan(30);
    expect(battle.nodeResult()).toMatchObject({ status: 'won', cycle: result.cycle, actionValue: result.av });
  });

  it('keeps unknown objectives and unsupported mechanisms distinct from a terminal win', () => {
    const unknown = new BattleRuntime({ ...scenario([strike('enemy')]),
      nodeObjective: { kind: 'unsupported', reason: 'The source does not establish the time limit' },
    });
    expect(unknown.advance().status).toBe('waveCleared');
    expect(unknown.nodeResult()).toMatchObject({ status: 'unsupported', wavesCleared: 1,
      reason: 'The source does not establish the time limit' });
    const blocked = new BattleRuntime(scenario([{ kind: 'unsupported', reason: 'Unknown enemy skill' }]));
    blocked.advance();
    expect(blocked.nodeResult()).toMatchObject({ status: 'unsupported', wavesCleared: 0, reason: 'Unknown enemy skill' });
  });
});
