import { describe, expect, it } from 'vitest';
import { BattleRuntime, createWaveOneDefinition } from '../../src/index.js';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { train } from '../../src/battle/profiles/allies/cerydra.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';
import type { DamageTrace, Fact, Step } from '../../src/battle/types.js';
import { enemyDefinition } from '../../src/battle/profiles/enemies.js';

const data = waveOne as WaveOneData;

function raidOpening(): Step[] {
  const cerydra = data.players.find((player) => player.id === 'cerydra');
  if (!cerydra) throw new Error('测试缺少刻律德菈配装');
  return [
    { kind: 'compute', run: (view) => train(view, cerydra, 'archer', false) },
    { kind: 'counter', entity: 'cerydra', key: 'military-charge', amount: 6, set: true },
    { kind: 'modifier', modifier: { id: 'test:peerage', source: 'cerydra', key: 'peerage', name: '爵位', holder: 'archer' } },
  ];
}

describe('第一波我方 Profile', () => {
  it('先施加 Archer 光锥的进战攻击力，秘技群攻后再挂军功', () => {
    const battle = new BattleRuntime(createWaveOneDefinition(), { mode: 'seeded', seed: 1 });
    const opening = battle.advance();
    expect(opening.status).toBe('waiting');
    expect(opening.pointLimit).toBe(9);
    expect(opening.points).toBe(6);
    expect(opening.entities.some(({ definition }) => definition.profile === 'ica')).toBe(false);
    expect(opening.modifiers.some(({ holder, key }) => holder === 'archer' && key === 'military-merit')).toBe(true);
    const healed = battle.history().filter(({ kind, label }) => kind === 'event' && label === 'healed')
      .map(({ detail }) => detail as Fact).filter(({ actor }) => actor === 'hyacine');
    expect(healed.map(({ amount }) => amount)).toEqual([0, 0, 0, 0]);
    expect(opening.entities.find(({ definition }) => definition.id === 'hyacine')?.counters['ica-healing'])
      .toBe(healed.reduce((total, { nominalAmount }) => total + (nominalAmount ?? 0), 0));
    const hits = battle.history().filter(({ kind, label }) => kind === 'damage' && label === '千里眼');
    expect(hits).toHaveLength(2);
    for (const hit of hits) {
      const sources = (hit.detail as DamageTrace).reads.flatMap(({ contributions }) =>
        contributions.map(contribution => contribution.source.effectId));
      expect(sources).toContain('ideal-opening');
      expect(sources).not.toContain('military-merit');
    }
  });

  it('在首波验收回放中将 Archer 连发增益计入战技增伤', () => {
    const definition = createWaveOneDefinition();
    const selections = [
      [145, 'window:20', '402301001'], [146, 'window:22', 'cerydra'], [173, 'window:29', '402301002'],
      [260, 'window:45', 'skill'], [261, 'window:47', 'archer'], [304, 'window:54', 'skill'],
      [305, 'window:56', 'unicorn'], [352, 'window:69', 'unicorn'],
    ] as const;
    const battle = BattleRuntime.replay(definition, {
      schema: 1, scenario: definition.id, version: definition.version, mode: 'seeded', seed: 1,
      budget: 100000, end: 424, endTrace: 244, endStatus: 'waiting',
      inputs: selections.map(([tick, window, selected]) => ({ tick, window, selected, kind: 'choice' })),
    });
    const damage = (label: string) => battle.history().filter((event) => event.kind === 'damage' && event.label === label)
      .map((event) => event.detail as DamageTrace);
    const arrows = damage('伪•螺旋剑');
    expect(arrows.map(({ result }) => Math.trunc(result.damage))).toEqual([103667, 161433]);
    expect(arrows[1]?.result.boost.terms).toContainEqual({ value: 1 });
    expect(damage('千里眼').map(({ result }) => Math.trunc(result.damage))).toEqual([24483, 24483]);
    expect(damage('军功·附加伤害').map(({ result }) => Math.trunc(result.damage))).toEqual([7246, 7246]);
  });

  it('免费复制先于原战技扣点，五次手动战技外允许第六次伤害', () => {
    const definition = createWaveOneDefinition();
    const battle = new BattleRuntime({
      ...definition, opening: raidOpening(), points: 12, pointLimit: 20,
      entities: definition.entities.map((entity) => ({
        ...entity, natural: entity.id === 'archer', initialAgRatio: entity.id === 'archer' ? 0 : 1,
      })),
    }, { mode: 'seeded', seed: 2 });

    let snapshot = battle.advance();
    expect(snapshot.window?.kind).toBe('skill');
    if (!snapshot.window) throw new Error('测试缺少首回合技能窗口');
    battle.submit(snapshot.window.id, 'skill');
    for (let manual = 0; manual < 5; manual++) {
      snapshot = battle.advance();
      expect(snapshot.window?.kind).toBe('target');
      if (!snapshot.window) throw new Error('测试缺少连发目标窗口');
      battle.submit(snapshot.window.id, 'unicorn');
    }
    snapshot = battle.advance();
    expect(snapshot.status).toBe('waiting');
    expect(snapshot.window?.kind).toBe('skill');
    const history = battle.history();
    const hits = history.filter(({ kind, label }) => kind === 'damage' && label === '伪•螺旋剑');
    const costs = history.filter(({ kind, label, detail }) => kind === 'event' && label === 'pointsSpent' &&
      (detail as Fact).actor === 'archer');
    const refunds = history.filter(({ kind, label, detail }) => kind === 'event' && label === 'pointsGained' &&
      (detail as Fact).actor === 'archer');
    expect(hits).toHaveLength(6);
    expect(costs.map(({ detail }) => (detail as Fact).amount)).toEqual([2, 2, 2, 2, 2]);
    expect(refunds.map(({ detail }) => (detail as Fact).amount)).toEqual([2]);
    expect((hits[0]?.sequence ?? Infinity)).toBeLessThan(costs[0]?.sequence ?? 0);
    expect(snapshot.points).toBe(4);
  });

  it('复制击杀召唤者后，原攻击重选时排除同时死亡的召唤物', () => {
    const definition = createWaveOneDefinition();
    const battle = new BattleRuntime({
      ...definition, opening: raidOpening(), points: 3, entities: [
        ...definition.entities.map((entity) => ({
          ...entity, natural: entity.id === 'archer', initialAgRatio: entity.id === 'archer' ? 0 : 1,
          stats: entity.id === 'griffin'
            ? { ...entity.stats, hp: { mode: 'split' as const, convertible: 1, converted: 0, white: 1 } }
            : entity.stats,
        })),
        { ...enemyDefinition(data.summon, 3), summoner: 'griffin', natural: false },
      ],
    }, { mode: 'seeded', seed: 4 });
    const first = battle.advance().window;
    if (!first) throw new Error('测试缺少首回合技能窗口');
    battle.submit(first.id, 'skill');
    const aim = battle.advance().window;
    if (!aim) throw new Error('测试缺少目标窗口');
    battle.submit(aim.id, 'griffin');
    const after = battle.advance();
    const hits = battle.history().filter(({ kind, label }) => kind === 'damage' && label === '伪•螺旋剑');
    expect(hits.map(({ detail }) => (detail as DamageTrace).target)).toEqual(['griffin', 'unicorn']);
    expect(after.entities.find(({ definition }) => definition.id === data.summon.id)?.hp).toBe(0);
  });
});
