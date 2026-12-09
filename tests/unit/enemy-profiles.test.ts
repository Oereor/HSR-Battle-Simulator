import { describe, expect, it } from 'vitest';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { formationOccupants, formationTargets } from '../../src/battle/formation.js';
import { createEnemyProfiles, enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';
import type { EntityDefinition, EntityProfile, InputWindow } from '../../src/battle/types.js';
import type { StatSeed } from '../../src/stat/types.js';

const data = waveOne as WaveOneData;

function stat(value: number, white = false): StatSeed {
  return {
    mode: 'split', convertible: value, converted: 0,
    ...(white ? { white: value } : {}),
  };
}

function makeBattle(attack: boolean, interrupt?: 'break' | 'control') {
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
        : [{ kind: 'modifier' as const, modifier: { id: 'test:control', key: 'control', name: '控制', holder: 'griffin',
          source: actor, blocksAction: true } }],
    } satisfies EntityProfile['skills'][number]] : [])],
  };
  return new BattleRuntime({
    id: 'enemy-fixture', version: '1', points: 3, pointLimit: 5, simplifiedBreak: true, opening: [],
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
  it('狮鹫在同一自然回合继续横扫并召唤四只鹰，狮鹫死亡时四只鹰自毁', () => {
    const battle = makeBattle(true);
    expect(choose(battle).window?.options.map(({ id }) => id)).toEqual(['402301001']);
    choose(battle);
    const sweep = choose(battle);
    expect(sweep.av).toBeCloseTo(5_000 / 158.4);
    expect(sweep.window?.options.map(({ id }) => id)).toEqual(['402301002']);
    const afterSweep = choose(battle);
    const eagles = afterSweep.entities.filter(({ definition }) => definition.summoner === 'griffin');
    expect(eagles.map(({ hp }) => hp)).toEqual(Array(4).fill(data.summon.hp));
    expect(formationTargets(afterSweep.entities, 'enemy', 'leftToRight').map(({ definition }) => definition.id)).toEqual([
      'griffin:eagle:1:3', 'griffin:eagle:1:1', 'unicorn', 'griffin', 'griffin:eagle:1:2', 'griffin:eagle:1:4',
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
      .toEqual([0, 0, 0, 0]);
    expect(formationOccupants(afterKill.entities, 'enemy').map(({ definition }) => definition.id))
      .toEqual(['unicorn', 'griffin']);
    expect(battle.history().filter(({ kind, label, detail }) =>
      kind === 'event' && label === 'entityDied' && (detail as { reason?: string }).reason === 'summonerDied').length)
      .toBe(4);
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

  it.each(['break', 'control'] as const)('第二动窗口期间因 %s 取消狮鹫请求', (interrupt) => {
    const battle = makeBattle(false, interrupt);
    choose(battle);
    choose(battle);
    const waiting = battle.advance();
    const oldWindow = waiting.window!;
    const request = waiting.requests.find(({ kind }) => kind === 'extraAction');
    expect(oldWindow).toMatchObject({ origin: 'insertSkill', ultimate: 'interrupt', actor: 'griffin' });
    expect(request).toMatchObject({ stage: 'preparing' });
    battle.queueUltimate('ally:1', 'ultimate');

    expect(battle.advance().status).toBe('waiting');
    expect(() => battle.submit(oldWindow.id, '402301002')).toThrow();
    const history = battle.history();
    expect(history).toContainEqual(expect.objectContaining({ kind: 'requestCancelled', cause: request?.id }));
    expect(history.some(({ kind, cause }) => kind === 'requestStarted' && cause === request?.id)).toBe(false);
    expect(battle.snapshot().entities.some(({ definition }) => definition.summoner === 'griffin')).toBe(false);
  });
});
