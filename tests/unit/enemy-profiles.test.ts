import { continuePostActions } from '../fixtures/battle-input.js';
import { describe, expect, it } from 'vitest';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { formationOccupants, formationTargets } from '../../src/battle/formation.js';
import { createEnemyProfiles, enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';
import type { EntityDefinition, EntityProfile, Fact, InputWindow } from '../../src/battle/types.js';
import type { StatSeed } from '../../src/stat/types.js';

const data = waveOne as WaveOneData;

function stat(value: number, white = false): StatSeed {
  return {
    mode: 'split', convertible: value, converted: 0,
    ...(white ? { white: value } : {}),
  };
}

function makeBattle(attack: boolean, interrupt?: 'break' | 'control' | 'advance') {
  const allies: EntityDefinition[] = [1, 2, 3, 4].map((slot) => ({
    id: `ally:${slot}`, name: `队友 ${slot}`, slot, profile: 'ally-fixture', team: 'ally', level: 80, energyMax: 100,
    ...(slot === 1 && interrupt ? { initialEnergy: 100 } : {}),
    stats: {
      hp: stat(10_000_000, true), atk: stat(1000, true), def: stat(1000, true),
      spd: stat(attack ? 201 - slot : 112 + slot, true), effect_res: stat(0),
    },
  }));
  const ally: EntityProfile = {
    id: 'ally-fixture',
    skills: [{
      id: 'basic', name: '普攻', category: 'basic',
      ...(attack ? { targets: (view) => view.entities
        .filter((entity) => entity.hp > 0 && entity.definition.team === 'enemy')
        .map(({ definition }) => ({ id: definition.id, label: definition.name })),
      } satisfies Pick<EntityProfile['skills'][number], 'targets'> : {}),
      plan: (_view, actor, target) => target ? [{ kind: 'attack', attack: {
        actor, label: '测试伤害', category: 'basic', element: 'quantum',
        hits: [{ targets: [target], flat: 20_000_000, crit: false }],
      } }] : [],
    }, ...(interrupt ? [{
      id: 'ultimate', name: '测试终结技', category: 'ultimate' as const, energyCost: 100,
      plan: (_view, actor) => interrupt === 'break'
        ? [{ kind: 'attack' as const, attack: { actor, label: '破韧', category: 'ultimate' as const, element: 'quantum' as const,
          hits: [{ targets: ['griffin'], flat: 1, toughness: 100_000, crit: false }] } }]
        : interrupt === 'advance' ? [{ kind: 'advanceBatch', targets: [{ entity: 'griffin', ratio: 0.2 }] }]
          : [{ kind: 'modifier' as const, modifier: { id: 'test:control', key: 'control', name: '控制', holder: 'griffin',
          source: actor, blocksAction: true } }],
    } satisfies EntityProfile['skills'][number]] : [])],
  };
  return new BattleRuntime({
    id: 'enemy-fixture', version: '1', points: 3, pointLimit: 5, enemyCapacity: 5, opening: [],
    entities: [...allies, ...data.enemies.map((record, index) => enemyDefinition(record, index + 1))],
    profiles: [ally, ...createEnemyProfiles(data)],
  }, { mode: 'observed', seed: 42 });
}

function choose(battle: BattleRuntime, select: (window: InputWindow) => string | undefined = () => undefined) {
  const snapshot = battle.advance();
  const window = snapshot.window;
  if (!window) return snapshot;
  const value = select(window) ?? window.options[0]?.id;
  if (!value) throw new Error(`Missing choice for ${window.label}`);
  battle.submit(window.id, value);
  return snapshot;
}

describe('首波敌方 Profile', () => {
  it('狮鹫在同一自然回合横扫并召唤三只鹰，狮鹫死亡时铁鹰自毁', () => {
    const battle = makeBattle(true);
    expect(choose(battle).window?.options.map(({ id }) => id)).toEqual(['402301001']);
    choose(battle);
    const sweep = choose(battle);
    expect(sweep.av).toBeCloseTo(5_000 / 158.4);
    expect(sweep.window?.options.map(({ id }) => id)).toEqual(['402301002']);
    const afterSweep = choose(battle);
    const eagles = afterSweep.entities.filter(({ definition }) => definition.summoner === 'griffin');
    expect(eagles.map(({ hp }) => hp)).toEqual(Array(3).fill(data.summon.hp));
    expect(formationTargets(afterSweep.entities, 'enemy', 'leftToRight').map(({ definition }) => definition.id)).toEqual([
      'griffin:eagle:1:3', 'griffin:eagle:1:1', 'unicorn', 'griffin', 'griffin:eagle:1:2',
    ]);
    expect(afterSweep.entities.find(({ definition }) => definition.id === 'griffin')?.turns).toBe(1);
    const sweepHits = battle.history().filter(({ kind, label, detail }) => {
      const event = detail as { actor?: string; target?: string; modifier?: string } | undefined;
      return kind === 'event' && event?.actor === 'griffin' && event.target?.startsWith('ally:') &&
        (label === 'damage' || label === 'modifierAdded' && event.modifier?.includes(':brand:'));
    }).map(({ label, detail }) => [label, (detail as { target: string }).target]);
    expect(sweepHits).toEqual([
      ['damage', 'ally:1'], // 穿透黑暗
      ['damage', 'ally:4'], ['modifierAdded', 'ally:4'],
      ['damage', 'ally:3'], ['modifierAdded', 'ally:3'],
      ['damage', 'ally:2'], ['modifierAdded', 'ally:2'],
    ]);

    choose(battle, (window) => window.options.some(({ id }) => id === 'griffin') ? 'griffin' : undefined);
    const afterKill = battle.advance();
    expect(afterKill.entities.filter(({ definition }) => definition.summoner === 'griffin').map(({ hp }) => hp))
      .toEqual([0, 0, 0]);
    expect(formationOccupants(afterKill.entities, 'enemy').map(({ definition }) => definition.id))
      .toEqual(['unicorn']);
    expect(battle.history().filter(({ kind, label, detail }) =>
      kind === 'event' && label === 'entityDied' && (detail as { reason?: string }).reason === 'summonerDied').length)
      .toBe(3);
    expect(afterKill.actionOrder.natural.flatMap(({ actions }) => actions).some(({ entity }) =>
      entity === 'griffin' || entity.startsWith('griffin:eagle:'))).toBe(false);
  });

  it('混合印记独立造成生命上限比例伤害并推条，纠缠在被控队友下一次行动前结算', () => {
    const battle = makeBattle(false);
    for (let count = 0; count < 90; count++) {
      const snapshot = choose(battle);
      if (snapshot.status === 'blocked') throw new Error(snapshot.diagnostic);
      if (battle.history().some(({ kind, label }) => kind === 'damage' && label === '纠缠')) break;
    }
    const history = battle.history();
    expect(history.filter(({ kind, label, detail }) =>
      kind === 'event' && label === 'hpChanged' && (detail as { amount?: number }).amount === -2_500_000).length)
      .toBeGreaterThan(0);
    expect(history).toContainEqual(expect.objectContaining({ kind: 'damage', label: '纠缠' }));
  });

  it('狮鹫第一动完成后可提前下一代，第二动沿用原自然回合', () => {
    const battle = makeBattle(false, 'advance');
    const first = choose(battle);
    choose(battle);
    const afterFirst = battle.advance();
    const window = afterFirst.window!;
    expect(window).toMatchObject({ kind: 'postAction', actor: 'griffin', context: { turn: first.window?.context.turn } });
    const next = afterFirst.queue.find(({ entity }) => entity === 'griffin')!;
    expect(next.eligible).toBe(true);
    const subsequent = afterFirst.actionOrder.naturalTurn?.subsequent[0];
    if (!subsequent) throw new Error('缺少已计划第二动');
    expect(subsequent).toMatchObject({ request: expect.any(String), action: expect.any(String) });
    battle.queueUltimate('ally:1', 'ultimate', window.id);
    battle.submit(window.id, 'continue');
    const second = battle.advance();
    expect(second.window).toMatchObject({ origin: 'insertSkill', actor: 'griffin',
      context: { action: subsequent.action, turn: first.window?.context.turn, request: subsequent.request } });
    expect(second.av).toBe(afterFirst.av);
    expect(second.queue.find(({ id }) => id === next.id)?.remainingAV).toBeCloseTo(next.remainingAV * 0.8);
    expect(second.entities.find(({ definition }) => definition.id === 'griffin')?.turns).toBe(1);
  });

  it.each(['turnStarted', 'skillEnded'] as const)('印记纠缠在 %s 检查普通推条资格', (boundary) => {
    const seed = makeBattle(false).snapshot();
    const ally = { ...seed.entities[0]!.definition, initialAgRatio: 0 };
    const unicornRecord = data.enemies.find(({ id }) => id === 'unicorn')!;
    const profiles = createEnemyProfiles(data);
    const unicorn = profiles.find(({ id }) => id === 'unicorn')!;
    const sweep = unicorn.skills.find(({ id }) => id === '402302002')!;
    const battle = new BattleRuntime({
      id: 'mark-push', version: '1', points: 3, pointLimit: 5,
      entities: [ally, { ...enemyDefinition(unicornRecord, 1), natural: false }],
      opening: [{ kind: 'modifier', modifier: {
        id: 'fire-test', key: 'eagle-brand', name: '艾格勒印记', source: 'unicorn', holder: ally.id,
      } }],
      profiles: [...profiles, {
        id: ally.profile, skills: [{ id: 'basic', name: '普攻', category: 'basic', plan: () => [] }],
        listeners: () => [{ kind: boundary, run: (fact, view) => fact.actor === ally.id &&
          !view.entities.find(({ definition }) => definition.id === ally.id)?.counters['mark-test'] ? [
            { kind: 'counter', entity: ally.id, key: 'mark-test', amount: 1 },
            { kind: 'enqueue', request: { kind: 'ability', actor: 'unicorn', label: '测试插入天马横扫',
              steps: [{ kind: 'compute', run: (latest) => sweep.plan(latest, 'unicorn') }] } },
          ] : [] }],
      }],
    }, { mode: 'observed' });
    for (let i = 0; i < 400 && !battle.snapshot().modifiers.some(({ key }) => key === 'enemy-entangle'); i++) {
      const window = battle.snapshot().window;
      if (window) battle.submit(window.id, window.label === '印记纠缠' ? 'yes' : window.options[0]!.id);
      else battle.step();
    }
    expect(battle.snapshot().modifiers.some(({ key }) => key === 'enemy-entangle')).toBe(true);
    const changes = battle.history().filter(({ label, detail }) =>
      label === 'timelineAdjusted' && (detail as Fact).target === ally.id).map(({ detail }) => (detail as Fact).amount);
    if (boundary === 'turnStarted') expect(changes).toEqual([]);
    else expect(changes).toEqual([expect.any(Number)]);
    if (boundary === 'skillEnded') expect(changes[0]).toBeGreaterThan(0);
  });

  it.each(['break', 'control'] as const)('第二动窗口期间因 %s 取消狮鹫请求', (interrupt) => {
    const battle = makeBattle(false, interrupt);
    choose(battle);
    choose(battle);
    const waiting = continuePostActions(battle);
    const oldWindow = waiting.window!;
    const request = waiting.requests.find(({ kind }) => kind === 'extraAction');
    expect(oldWindow).toMatchObject({ origin: 'insertSkill', ultimate: 'interrupt', actor: 'griffin' });
    expect(request).toMatchObject({ stage: 'preparing' });
    battle.queueUltimate('ally:1', 'ultimate', battle.snapshot().window?.id);

    expect(battle.advance().status).toBe('waiting');
    expect(() => battle.submit(oldWindow.id, '402301002')).toThrow();
    const history = battle.history();
    expect(history).toContainEqual(expect.objectContaining({ kind: 'requestCancelled', cause: request?.id }));
    expect(history.some(({ kind, cause }) => kind === 'requestStarted' && cause === request?.id)).toBe(false);
    expect(battle.snapshot().entities.some(({ definition }) => definition.summoner === 'griffin')).toBe(false);
  });
});
