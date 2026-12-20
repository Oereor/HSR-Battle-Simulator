import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { advanceSolver, applySolverAction } from '../../src/battle/solver-driver.js';
import type { BattleDefinition, EntityDefinition, Skill } from '../../src/battle/types.js';

const basic: Skill = { id: 'basic', name: 'Basic', category: 'basic', plan: () => [] };
const finish: Skill = {
  id: 'finish', name: 'Finish', category: 'skill',
  targets: view => view.entities.filter(unit => unit.definition.team === 'enemy' && unit.hp > 0)
    .map(({ definition: { id, name } }) => ({ id, label: name })),
  plan: (_view, actor, target) => [{ kind: 'loseHp', source: actor, target: target!, amount: 100 }],
};

function fixture(ultimates = false, enemySkills: readonly Skill[] = [basic]): BattleDefinition {
  const stat = (white: number) => ({ white, mode: 'split' as const, convertible: white, converted: 0 });
  const entity = (id: string, team: EntityDefinition['team'], slot: number, natural: boolean): EntityDefinition => ({
    id, team, profile: id, name: id, level: 80, slot, natural, energyMax: 100, initialEnergy: 100,
    stats: { hp: stat(100), spd: stat(100) },
  });
  const ultimate: Skill = {
    id: 'ultimate', name: 'Ultimate', category: 'ultimate', energyCost: 100,
    targets: () => [{ id: 'ally', label: 'Ally' }],
    plan: () => [{ kind: 'chance', label: 'fixture chance', probability: () => 0.5,
      success: () => [{ kind: 'points', amount: 1 }] }],
  };
  return {
    id: 'test-solver-driver', version: '1', opening: [], points: 3, pointLimit: 5,
    entities: [{ ...entity('enemy', 'enemy', 1, true), initialAgRatio: 0 },
      entity('ally', 'ally', 1, true), entity('other', 'ally', 2, false)],
    profiles: [{ id: 'enemy', skills: enemySkills }, { id: 'ally', skills: [basic, finish, ...(ultimates ? [ultimate] : [])] },
      { id: 'other', skills: ultimates ? [ultimate] : [] }],
    nodeObjective: { kind: 'complete-waves', waves: 1, timeLimit: { kind: 'none' } },
  };
}

function next(runtime: BattleRuntime, options?: Parameters<typeof advanceSolver>[1]) {
  const stop = advanceSolver(runtime, options ?? { sample: 'windows' });
  if (stop.kind !== 'decision') throw new Error(JSON.stringify(stop));
  return stop;
}

describe('solver decision driver', () => {
  it('advances deterministic enemy input and chooses only the allied legal target', () => {
    const runtime = new BattleRuntime(fixture());
    const skill = next(runtime);
    expect(skill.context).toMatchObject({ actor: 'ally', kind: 'skill', control: 'player' });
    expect(runtime.exportReplay().inputs[0]?.context.actor).toBe('enemy');
    const action = skill.actions.find(candidate => candidate.kind === 'choose' && candidate.selected === 'finish')!;
    applySolverAction(runtime, action);
    const target = next(runtime);
    expect(target.context).toMatchObject({ actor: 'ally', kind: 'target' });
    expect(() => applySolverAction(runtime, action)).toThrow();
    applySolverAction(runtime, target.actions[0]!);
    expect(advanceSolver(runtime)).toMatchObject({ kind: 'terminal', result: { status: 'won', cycle: 0 } });
  });

  it('reports an unsupported enemy choice with more than one available option', () => {
    const runtime = new BattleRuntime(fixture(false, [basic, { ...basic, id: 'other' }]));
    expect(advanceSolver(runtime)).toMatchObject({ kind: 'unsupported', reason: expect.stringContaining('enemy') });
    const { window } = runtime.searchWindow()!;
    const { tick } = runtime.searchPosition();
    const input = { tick, window: window.id, selected: 'basic', label: 'Basic' };
    expect(() => applySolverAction(runtime, { kind: 'choose', ...input })).toThrow('没有当前选择的控制权');
    expect(() => applySolverAction(runtime, { kind: 'pass', ...input })).toThrow('没有当前选择的控制权');
    expect(runtime.exportReplay().inputs).toHaveLength(0);
  });

  it('queues multiple ultimates within one forced continuation and waits for their target windows', () => {
    const runtime = new BattleRuntime(fixture(true));
    const first = next(runtime);
    expect(first.context).toMatchObject({ actor: 'enemy', kind: 'enemy' });
    // This window can be suspended. Let its only enemy choice proceed first.
    applySolverAction(runtime, first.actions.find(action => action.kind === 'pass')!);
    const after = next(runtime);
    expect(after.context.kind).toBe('postAction');
    const ult = after.actions.find(action => action.kind === 'ultimate' && action.actor === 'ally')!;
    applySolverAction(runtime, ult);
    const same = next(runtime);
    const second = same.actions.find(action => action.kind === 'ultimate' && action.actor === 'other')!;
    expect(second).toMatchObject({ kind: 'ultimate', window: expect.stringMatching(/^window:/) });
    expect(second).toHaveProperty('window', 'window' in ult ? ult.window : undefined);
    applySolverAction(runtime, second);
    // Reserved ultimates remove any further choice at the post-action window.
    const target = next(runtime);
    expect(target.context).toMatchObject({ kind: 'target', origin: 'ultimateTarget', control: 'player' });
    expect(target.actions).toMatchObject([{ kind: 'choose', selected: 'ally' }]);
  });

  it('restores the same no-window prefix and keeps sibling RNG and Trace independent', () => {
    const definition = fixture(true);
    const original = new BattleRuntime(definition, { checkpoints: false });
    const initial = next(original, { sample: 'every-step' });
    expect(initial.context.kind).toBe('no-window');
    const intent = initial.actions.find(action => action.kind === 'ultimate')!;
    applySolverAction(original, intent);
    const prefix = original.exportReplay();
    const normal = BattleRuntime.replay(definition, prefix);
    const left = BattleRuntime.replay(definition, prefix, { checkpoints: false });
    const right = BattleRuntime.replay(definition, prefix, { checkpoints: false });
    expect(original.inspectionCheckpoints()).toHaveLength(0);
    expect(normal.history()).toEqual(original.history());
    expect(normal.snapshot()).toEqual(left.snapshot());
    const first = next(left);
    const other = next(right);
    expect(first.context.kind).toBe('target');
    expect(first.actions).toEqual(other.actions);
    applySolverAction(right, other.actions[0]!);
    applySolverAction(left, first.actions[0]!);
    const evidence = (runtime: BattleRuntime) => runtime.history()
      .find(entry => entry.kind === 'decision' && entry.label === 'fixture chance');
    let follow = next(left);
    expect(follow).toEqual(next(right));
    for (let extra = 0; extra < 4 && !evidence(left); extra++) {
      const pass = follow.actions.find(action => action.kind !== 'ultimate')!;
      applySolverAction(left, pass);
      applySolverAction(right, pass);
      follow = next(left);
      expect(follow).toEqual(next(right));
    }
    expect(left.exportReplay()).toEqual(right.exportReplay());
    expect(evidence(left)).toBeDefined();
    expect(evidence(left)).toEqual(evidence(right));
    const rightPrefix = right.exportReplay();
    applySolverAction(left, follow.actions[0]!);
    expect(left.exportReplay()).not.toEqual(rightPrefix);
    expect(right.exportReplay()).toEqual(rightPrefix);
    expect(original.exportReplay()).toEqual(prefix);
  });

  it('prunes expired objectives without marking a loss and reports scheduler cancellation', () => {
    const runtime = new BattleRuntime(fixture());
    const skill = next(runtime);
    applySolverAction(runtime, skill.actions.find(action => action.kind === 'choose' && action.selected === 'basic')!);
    expect(advanceSolver(runtime, { maxCycle: 0 })).toMatchObject({
      kind: 'objective-pruned', progress: { cycle: 1 },
    });
    expect(runtime.nodeResult()).toMatchObject({ status: 'pending', cycle: 1 });
    expect(advanceSolver(runtime, { cancelled: () => true })).toMatchObject({ kind: 'cancelled' });
    expect(advanceSolver(runtime, { deadline: 0 })).toMatchObject({ kind: 'budget' });
    expect(advanceSolver(new BattleRuntime(fixture(), { mode: 'observed' }))).toMatchObject({ kind: 'unsupported' });
  });

  it('accepts a zero-cycle win after more than 150 cumulative AV across two waves', () => {
    const definition = fixture();
    const enemy = definition.entities[0]!;
    const runtime = new BattleRuntime({
      ...definition,
      nextWaves: [{ entities: [{ ...enemy, id: 'enemy2' }] }],
      nodeObjective: { kind: 'complete-waves', waves: 2, timeLimit: { kind: 'none' } },
    });
    for (const wave of [1, 2]) {
      const skill = next(runtime, { maxCycle: 0 });
      expect(skill.progress.wave).toBe(wave);
      applySolverAction(runtime, skill.actions.find(action => action.kind === 'choose' && action.selected === 'finish')!);
      applySolverAction(runtime, next(runtime, { maxCycle: 0 }).actions[0]!);
    }
    const end = advanceSolver(runtime, { maxCycle: 0 });
    expect(end).toMatchObject({
      kind: 'terminal', result: { status: 'won', cycle: 0, wavesCleared: 2, actionValue: 200 },
    });
  });
});
