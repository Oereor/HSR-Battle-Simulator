import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, BattleSnapshot, EntityDefinition, EntityProfile, Effect, Fact, Request, Step } from '../../src/battle/types.js';

function entity(id: string, natural = false): EntityDefinition {
  return {
    id, name: id, profile: id, slot: 1, level: 80, team: id === 'enemy' ? 'enemy' : 'ally',
    natural, initialAgRatio: natural ? 0 : 1, energyMax: 100, initialEnergy: 0,
    stats: { hp: { mode: 'total', effective: 1000 }, spd: { mode: 'total', effective: 100 } },
  };
}

function skills(skill: readonly Step[] = [], ultimate: readonly Step[] = []): EntityProfile['skills'] {
  return [
    { id: 'basic', name: '普攻', category: 'basic', plan: () => skill },
    { id: 'ultimate', name: '终结技', category: 'ultimate', energyCost: 100, plan: () => ultimate },
  ];
}

function enqueue(kind: Request['kind'], actor: string, steps: readonly Step[] = [], priority?: Request['priority']): Effect {
  return { kind: 'enqueue', request: { kind, actor, label: actor + ' · ' + kind, steps, ...(priority ? { priority } : {}) } };
}

function fixture(entities: BattleDefinition['entities'], profiles: BattleDefinition['profiles'],
  opening: readonly Step[] = []): BattleDefinition {
  return { id: 'action-order', version: 'test', points: 3, pointLimit: 5, entities, profiles, opening };
}

describe('行动后窗口与 Headless 投影', () => {
  it('一动前已有与新回满的终结技能同窗入队，追击完成后另开新窗', () => {
    const definition = fixture([
      { ...entity('a', true), initialEnergy: 100 }, entity('b'), entity('c'), entity('enemy'),
    ], [
      { id: 'a', skills: skills([{ kind: 'energy', entity: 'b', amount: 100 }]),
        listeners: () => [{ kind: 'skillEnded', run: ({ skill }) => skill === 'basic' ?
          [enqueue('followUp', 'a', [{ kind: 'energy', entity: 'c', amount: 100 }])] : [] }] },
      { id: 'b', skills: skills() }, { id: 'c', skills: skills() }, { id: 'enemy', skills: [] },
    ]);

    function record(step: boolean) {
      const battle = new BattleRuntime(definition);
      function advance(): BattleSnapshot {
        if (!step) return battle.advance();
        let state = battle.snapshot();
        while (state.status === 'running') state = battle.step();
        return state;
      }
      const natural = advance().window!;
      expect(natural.kind).toBe('skill');
      battle.submit(natural.id, 'basic');
      const stopped = advance();
      const window = stopped.window!;
      expect(window).toMatchObject({ kind: 'postAction', context: { action: natural.context.action, turn: natural.context.turn },
        ultimates: [{ actor: 'a' }, { actor: 'b' }] });
      expect(stopped.actionOrder.pending).toMatchObject([{ kind: 'followUp', stage: 'queued', waiting: '等待输入' }]);
      const nextNatural = stopped.actionOrder.natural.flatMap(({ actions }) => actions).find(({ entity }) => entity === 'a');
      expect(nextNatural).toMatchObject({ eligible: true, id: expect.not.stringMatching(natural.context.action!) });
      expect(() => battle.queueUltimate('a', 'ultimate', natural.id)).toThrow('过期');
      battle.queueUltimate('b', 'ultimate', window.id);
      expect(battle.snapshot().window).toMatchObject({ id: window.id, ultimates: [{ actor: 'a' }] });
      expect(battle.snapshot().entities.find(({ definition }) => definition.id === 'b')?.energy).toBe(100);
      battle.queueUltimate('a', 'ultimate', window.id);
      expect(battle.snapshot().window).toMatchObject({ id: window.id, ultimates: [], options: [{ id: 'continue' }] });
      battle.submit(window.id, 'continue');
      expect(() => battle.submit(window.id, 'continue')).toThrow('过期');
      const followUp = advance().window!;
      expect(followUp).toMatchObject({ kind: 'postAction', ultimates: [{ actor: 'c' }],
        context: { requestKind: 'followUp', turn: natural.context.turn } });
      expect(followUp.context.action).not.toBe(natural.context.action);
      const historyRow = battle.actionHistory().find(({ id }) => id === followUp.context.action)!;
      const checkpoint = battle.checkpoint(historyRow.checkpoint!)!;
      expect(checkpoint.snapshot.actionOrder.current?.phase).toBe('completed');
      expect(checkpoint.snapshot.actionOrder.pending.map(({ actor }) => actor)).toEqual(['b', 'a']);
      const position = battle.exportReplay();
      battle.inspect('a', checkpoint.id);
      battle.actionHistory();
      battle.snapshot();
      expect(battle.exportReplay()).toEqual(position);
      battle.queueUltimate('c', 'ultimate', followUp.id);
      battle.submit(followUp.id, 'continue');
      expect(advance().window?.kind).toBe('skill');
      expect(battle.history().filter(({ kind }) => kind === 'requestStarted').map(({ context }) =>
        [context.actor, context.requestKind])).toEqual([['a', 'followUp'], ['b', 'ultimate'], ['a', 'ultimate'], ['c', 'ultimate']]);
      return battle;
    }

    const continuous = record(false);
    const stepped = record(true);
    expect(stepped.exportReplay()).toEqual(continuous.exportReplay());
    expect(stepped.history()).toEqual(continuous.history());
    const replay = continuous.exportReplay();
    expect(replay.inputs.filter(({ kind }) => kind === 'ultimate').slice(0, 2).map(({ tick }) => tick))
      .toEqual([replay.inputs[1]!.tick, replay.inputs[1]!.tick]);
    const restored = BattleRuntime.replay(definition, replay);
    expect(restored.actionHistory()).toEqual(continuous.actionHistory());
    expect(restored.snapshot()).toEqual(continuous.snapshot());
    const corrupt = structuredClone(replay);
    const first = corrupt.inputs.find(({ kind }) => kind === 'ultimate')!;
    expect(() => BattleRuntime.replay(definition, {
      ...corrupt, inputs: corrupt.inputs.map((input) => input === first ? { ...input, context: { action: 'other' } } : input),
    })).toThrow('上下文');
  });

  it('精确同 AV 到点才打开候选，选择使用未来行动 ID 且可重放', () => {
    const definition = fixture([
      { ...entity('a', true), initialAgRatio: 1 }, { ...entity('b', true), initialAgRatio: 1 }, entity('enemy'),
    ], [{ id: 'a', skills: skills() }, { id: 'b', skills: skills() }, { id: 'enemy', skills: [] }]);
    const battle = new BattleRuntime(definition);
    const before = battle.snapshot().actionOrder.natural[0]!;
    expect(before.remainingAV).toBe(100);
    expect(battle.snapshot().window).toBeUndefined();
    const at = battle.advance();
    expect(at.window?.kind).toBe('avTie');
    expect(at.av).toBe(100);
    expect(at.window?.options.map(({ id }) => id)).toEqual(before.candidates);
    const chosen = before.actions.find(({ entity }) => entity === 'b')!;
    battle.submit(at.window!.id, chosen.id);
    const turn = battle.advance();
    expect(turn.window).toMatchObject({ actor: 'b', context: { action: chosen.id } });
    expect(turn.actionOrder.natural.flatMap(({ actions }) => actions).find(({ entity }) => entity === 'b')?.eligible).toBe(false);
    const choice = battle.history().find(({ kind, cause }) => kind === 'choice' && cause === at.window?.id)!;
    expect(battle.actionHistory().find(({ id }) => id === chosen.id)?.trace).toContain(choice.sequence);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(turn);
  });

  it('没有合法终结技时执行已入队追击并进入下一回合', () => {
    const definition = fixture([entity('a', true), entity('enemy')], [
      { id: 'a', skills: skills([enqueue('followUp', 'a')]) }, { id: 'enemy', skills: [] },
    ]);
    const battle = new BattleRuntime(definition);
    const first = battle.advance().window!;
    battle.submit(first.id, 'basic');
    const next = battle.advance();
    expect(next.window).toMatchObject({ kind: 'skill', actor: 'a' });
    expect(next.window?.context.turn).not.toBe(first.context.turn);
    expect(battle.history().filter(({ kind }) => kind === 'requestStarted').map(({ context }) => context.requestKind)).toEqual(['followUp']);
    expect(battle.history().some(({ kind, detail }) => kind === 'window' && (detail as { kind: string }).kind === 'postAction')).toBe(false);
  });

  it('以合成规则复现风堇自然回合内的追击、小伊卡与真珠额外回合', () => {
    const hyacine = { ...entity('hyacine', true), initialEnergy: 100 };
    const ica = { ...entity('ica'), summoner: 'hyacine' };
    const rain = { kind: 'modifier', modifier: {
      id: 'rain', name: '雨过天晴', key: 'rain', source: 'hyacine', holder: 'hyacine',
      lifetime: { entity: 'hyacine', boundary: 'start', turns: 3 },
    } } as const;
    const definition = fixture([hyacine, entity('pearl'), entity('tribbie'), entity('enemy')], [
      { id: 'hyacine', skills: skills([], [rain, { kind: 'spawn', entity: ica }, { kind: 'energy', entity: 'pearl', amount: 100 }]),
        listeners: () => [{ kind: 'skillEnded', run: (event) => {
          if (event.actor !== 'hyacine' || event.category !== 'ultimate' && !event.context?.request) return [];
          return [{ kind: 'enqueue', request: { kind: 'extra', actor: 'ica', label: '小伊卡', priority: 'chain',
            exclusive: true, steps: [{ kind: 'points', amount: 1 }] } }];
        } }] },
      { id: 'pearl', skills: skills([], [
        { kind: 'advanceBatch', targets: [{ entity: 'hyacine', ratio: 0.3 }] },
        { kind: 'enqueue', request: { kind: 'extra', actor: 'hyacine', label: '真珠授予额外回合' } },
      ]) },
      { id: 'tribbie', skills: [], listeners: () => [{ kind: 'skillEnded', run: ({ category }) => category === 'ultimate' ?
        [{ kind: 'enqueue', request: { kind: 'followUp', actor: 'tribbie', label: '缇宝追击', steps: [] } }] : [] }] },
      { id: 'ica', skills: [] }, { id: 'enemy', skills: [] },
    ]);
    const battle = new BattleRuntime(definition);
    const natural = battle.advance().window!;
    battle.queueUltimate('hyacine', 'ultimate', natural.id);
    let state = battle.step();
    for (let i = 0; i < 100 && !battle.ultimateOptions().some(({ actor }) => actor === 'pearl'); i++) state = battle.step();
    expect(state.status).toBe('running');
    battle.queueUltimate('pearl', 'ultimate');
    const extra = battle.advance();
    expect(extra.window).toMatchObject({ kind: 'skill', actor: 'hyacine',
      context: { naturalTurn: natural.context.turn, requestKind: 'extra' } });
    expect(extra.window?.context.turn).not.toBe(natural.context.turn);
    expect(extra.actionOrder.naturalTurn?.suspended).toBe(true);
    expect(extra.queue.find(({ entity }) => entity === 'hyacine')).toMatchObject({ eligible: false, remainingAV: 100 });
    expect(extra.modifiers.find(({ id }) => id === 'rain')?.lifetime?.turns).toBe(3);
    battle.submit(extra.window!.id, 'basic');
    const restored = battle.advance();
    expect(restored.window).toMatchObject({ kind: 'skill', actor: 'hyacine', context: natural.context });
    const actualOrder = battle.history().filter(({ kind }) => kind === 'requestStarted').map(({ context }) => context.actor);
    expect(actualOrder).toEqual(['hyacine', 'tribbie', 'ica', 'pearl', 'tribbie', 'hyacine', 'ica']);
    expect(battle.history().some(({ label, detail }) => label === 'timelineAdjusted' && (detail as Fact).target === 'hyacine')).toBe(false);
    expect(restored.modifiers.find(({ id }) => id === 'rain')?.lifetime?.turns).toBe(3);
    battle.submit(restored.window!.id, 'basic');
    expect(battle.advance().modifiers.find(({ id }) => id === 'rain')?.lifetime?.turns).toBe(2);
    const history = battle.actionHistory().find(({ id }) => id === natural.context.action);
    expect(history?.continuations.map(({ kind }) => kind)).toEqual(['actionSuspended', 'actionResumed']);
  });
});
