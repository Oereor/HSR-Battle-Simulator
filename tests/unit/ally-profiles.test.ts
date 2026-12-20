import { continuePostActions } from '../fixtures/battle-input.js';
import { describe, expect, it } from 'vitest';
import { BattleRuntime, createWaveOneDefinition, waveOneOpening } from '../../src/index.js';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { train } from '../../src/battle/profiles/allies/cerydra.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';
import type { DamageTrace, Fact, Step } from '../../src/battle/types.js';
import { enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { resolveHit } from '../../src/battle/hit.js';
import { BattleState } from '../../src/battle/state.js';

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
    const battle = new BattleRuntime(definition, { mode: 'seeded', seed: 1 });
    for (const selected of ['402301001', 'cerydra', '402301002', 'skill', 'archer', 'skill', 'unicorn', 'unicorn']) {
      const window = continuePostActions(battle).window;
      if (!window) throw new Error('首波验收缺少预期输入节点');
      battle.submit(window.id, selected);
    }
    battle.advance();
    expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(battle.history());
    const damage = (label: string) => battle.history().filter((event) => event.kind === 'damage' && event.label === label)
      .map((event) => event.detail as DamageTrace);
    const arrows = damage('伪•螺旋剑');
    expect(arrows.map(({ result }) => Math.trunc(result.damage))).toEqual([103667, 161433]);
    expect(arrows[1]?.result.boost.terms).toContainEqual({ value: 1 });
    expect(damage('千里眼').map(({ result }) => Math.trunc(result.damage))).toEqual([24483, 24483]);
    expect(damage('军功·附加伤害').map(({ result }) => Math.trunc(result.damage))).toEqual([7246, 7246]);
  });

  it('支持 Archer 第一箭及续选窗口的终结技插入，并在回点后恢复连发资格', () => {
    const definition = createWaveOneDefinition();
    const scenario = {
      ...definition, opening: [], points: 2, pointLimit: 9,
      entities: definition.entities.map((entity) => ({
        ...entity, natural: entity.id === 'archer', initialAgRatio: entity.id === 'archer' ? 0 : 1,
        ...(entity.id === 'cerydra' || entity.id === 'sparkle' ? { initialEnergy: entity.energyMax ?? 0 } : {}),
      })),
    };
    const battle = new BattleRuntime(scenario);
    const skill = battle.advance().window!;
    battle.submit(skill.id, 'skill');
    const firstArrow = battle.advance().window!;
    expect(firstArrow.origin).toBe('ordinaryTarget');

    battle.queueUltimate('cerydra', 'ultimate', battle.snapshot().window?.id);
    expect(() => battle.submit(firstArrow.id, 'unicorn')).toThrow();
    const resumed = continuePostActions(battle).window!;
    expect(resumed).toMatchObject({ origin: 'ordinaryTarget', context: firstArrow.context });
    expect(resumed.id).not.toBe(firstArrow.id);
    battle.submit(resumed.id, 'unicorn');

    const chain = battle.advance().window!;
    expect(chain).toMatchObject({ origin: 'chainTarget', options: [{ id: 'end' }] });
    battle.queueUltimate('sparkle', 'ultimate', battle.snapshot().window?.id);
    const continued = battle.advance().window!;
    expect(continued).toMatchObject({ origin: 'chainTarget', context: chain.context });
    expect(continued.options).toContainEqual(expect.objectContaining({ id: 'unicorn' }));
    expect(continued.id).not.toBe(chain.id);
    battle.submit(continued.id, 'unicorn');
    battle.advance();

    const history = battle.history();
    expect(history.filter(({ label, detail }) => label === 'pointsSpent' && (detail as Fact).actor === 'archer'))
      .toHaveLength(2);
    expect(history.filter(({ kind, label }) => kind === 'damage' && label === '伪•螺旋剑')).toHaveLength(2);
    expect(history.filter(({ kind }) => kind === 'turnStarted')).toHaveLength(1);
    expect(BattleRuntime.replay(scenario, battle.exportReplay()).history()).toEqual(history);
  });

  it.each([
    { initialEnergy: 65, gains: [5, 5, 5, 5, 5, 5], finalEnergy: 126.5 },
    { initialEnergy: 75.5, gains: [5, 5, 5, 5, 3], finalEnergy: 130 },
  ])('奇袭两箭分别回能，未达上限继续回能至 $finalEnergy', ({ initialEnergy, gains, finalEnergy }) => {
    const definition = createWaveOneDefinition();
    const battle = new BattleRuntime({
      ...definition, opening: raidOpening(), points: 12, pointLimit: 20,
      entities: definition.entities.map((entity) => ({
        ...entity, natural: entity.id === 'archer', initialAgRatio: entity.id === 'archer' ? 0 : 1,
        ...(entity.id === 'cerydra' ? { initialEnergy } : {}),
      })),
    }, { mode: 'seeded', seed: 2 });

    let snapshot = battle.advance();
    const beforeShots = battle.history().length;
    expect(snapshot.window?.kind).toBe('skill');
    if (!snapshot.window) throw new Error('测试缺少首回合技能窗口');
    battle.submit(snapshot.window.id, 'skill');
    for (let manual = 0; manual < 5; manual++) {
      snapshot = battle.advance();
      expect(snapshot.window?.kind).toBe('target');
      if (!snapshot.window) throw new Error('测试缺少连发目标窗口');
      battle.submit(snapshot.window.id, 'unicorn');
    }
    snapshot = continuePostActions(battle);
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
    const recovery = history.slice(beforeShots).filter(({ kind, label, detail }) =>
      kind === 'event' && label === 'energyChanged' && (detail as Fact).target === 'cerydra');
    expect(recovery.map(({ detail }) => (detail as Fact).amount)).toEqual(gains);
    expect(recovery[0]!.sequence).toBeLessThan(hits[0]!.sequence);
    expect(recovery[1]!.sequence).toBeGreaterThan(hits[0]!.sequence);
    expect(recovery[1]!.sequence).toBeLessThan(hits[1]!.sequence);
    expect(snapshot.entities.find(({ definition }) => definition.id === 'cerydra')).toMatchObject({
      energy: finalEnergy, counters: { 'military-charge': 4 },
    });
  });

  it('奇袭的复制箭、原箭及附伤全部结算后才执行排入的终结技', () => {
    const definition = createWaveOneDefinition();
    const battle = new BattleRuntime({
      ...definition, opening: raidOpening(), points: 2, pointLimit: 9,
      entities: definition.entities.map((entity) => ({
        ...entity, natural: entity.id === 'archer', initialAgRatio: entity.id === 'archer' ? 0 : 1,
        ...(entity.id === 'sparkle' ? { initialEnergy: entity.energyMax ?? 0 } : {}),
      })),
    });
    const skill = battle.advance().window!;
    battle.submit(skill.id, 'skill');
    const aim = battle.advance().window!;
    battle.submit(aim.id, 'unicorn');
    for (let step = 0; step < 300 && !battle.history().some(({ kind, label }) => kind === 'damage' && label === '伪•螺旋剑'); step++) {
      expect(battle.step().status).toBe('running');
    }
    battle.queueUltimate('sparkle', 'ultimate', battle.snapshot().window?.id);
    expect(battle.advance().window?.origin).toBe('chainTarget');
    const history = battle.history();
    const ultimate = history.find(({ kind, label }) => kind === 'requestStarted' && label.startsWith('花火'));
    expect(ultimate).toBeDefined();
    expect(history.filter(({ kind, sequence }) => kind === 'damage' && sequence < ultimate!.sequence).map(({ label }) => label))
      .toEqual(['伪•螺旋剑', '军功·附加伤害', '伪•螺旋剑', '军功·附加伤害']);
  });

  it.each([false, true])('小伊卡阵亡时，风堇第一动完成状态为 %s 才应用提前', (afterAction) => {
    const definition = createWaveOneDefinition();
    const hyacine = definition.entities.find(({ id }) => id === 'hyacine')!;
    const ica = { ...hyacine, id: 'test:ica', profile: 'ica', summoner: 'hyacine', natural: false,
      stats: { ...hyacine.stats, all_dmg: { mode: 'split' as const, convertible: 0, converted: 0 } },
    };
    const battle = new BattleRuntime({
      ...definition, opening: [], entities: [
        ...definition.entities.map((entity) => ({
          ...entity, initialAgRatio: 0, natural: entity.id === 'hyacine',
          ...(entity.id === 'cerydra' ? { initialEnergy: entity.energyMax! } : {}),
        })), ica,
      ],
      profiles: definition.profiles.map((profile) => profile.id === 'cerydra' ? {
        ...profile, skills: [{ id: 'ultimate', name: '测试终结技', category: 'ultimate',
          energyCost: definition.entities.find(({ id }) => id === 'cerydra')!.energyMax!,
          plan: () => [{ kind: 'loseHp', source: 'cerydra', target: ica.id, amount: 1e6 }] }],
      } : profile),
    });
    const first = battle.advance().window!;
    expect(first).toMatchObject({ kind: 'skill', actor: 'hyacine' });
    if (afterAction) {
      battle.submit(first.id, 'basic');
      const target = battle.advance().window!;
      battle.submit(target.id, 'unicorn');
    }
    const input = battle.advance().window!;
    expect(input.kind).toBe(afterAction ? 'postAction' : 'skill');
    battle.queueUltimate('cerydra', 'ultimate', input.id);
    if (afterAction) battle.submit(input.id, 'continue');
    const next = continuePostActions(battle);
    expect(next.status, next.diagnostic).toBe('waiting');
    expect(next.entities.find(({ definition }) => definition.id === ica.id)?.hp).toBe(0);
    const advances = battle.history().filter(({ label, detail }) => label === 'timelineAdjusted' && (detail as Fact).target === 'hyacine');
    expect(advances.map(({ detail }) => (detail as Fact).amount)).toEqual(afterAction ? [-3000] : []);
  });

  it('保留小伊卡上一代的名义治疗，在重新召唤时仅移交一次', () => {
    const definition = createWaveOneDefinition({ opening: { ...waveOneOpening(),
      techniques: waveOneOpening().techniques.filter(t => t.actor !== 'hyacine') } });
    const owner = definition.entities.find(({ id }) => id === 'hyacine')!;
    const prior = 'test:ica';
    const battle = new BattleRuntime({
      ...definition,
      entities: definition.entities.map((entity) => ({
        ...entity, natural: entity.id === owner.id, initialAgRatio: 0,
      })),
      opening: [
        ...definition.opening.slice(3, 4),
        { kind: 'spawn', entity: { ...owner, id: prior, profile: 'ica', summoner: owner.id, natural: false,
          stats: { ...owner.stats, all_dmg: { mode: 'split', convertible: 0, converted: 0 } } } },
        { kind: 'heal', source: prior, target: owner.id, amount: 1234 },
        { kind: 'loseHp', source: 'griffin', target: prior, amount: 1e6 },
        { kind: 'depart', entity: prior, reason: '测试已阵亡的忆灵离场' },
      ],
    });
    const first = battle.advance();
    expect(first.window, first.diagnostic).toMatchObject({ actor: owner.id, kind: 'skill' });
    expect(first.entities.find(({ definition }) => definition.id === owner.id)?.counters['ica-healing-reserve']).toBe(1234);
    battle.submit(first.window!.id, 'skill');
    const afterSpawn = battle.advance();
    expect(afterSpawn.entities.find(({ definition }) => definition.id === 'ica:1')?.counters['ica-healing']).toBe(1234);
    expect(afterSpawn.entities.find(({ definition }) => definition.id === owner.id)?.counters['ica-healing-reserve']).toBe(0);
    expect(afterSpawn.entities.find(({ definition }) => definition.id === prior)?.counters['ica-healing']).toBe(0);
  });

  it.each([0, 1])('风堇终结技在小伊卡已召唤 %i 次后按风堇效率结算召唤回能', generation => {
    const definition = createWaveOneDefinition();
    const owner = definition.entities.find(({ id }) => id === 'hyacine')!;
    const enemy = definition.entities.find(({ id }) => id === 'griffin')!;
    const amount = generation === 0 ? 45 : 15;
    const ica = `ica:${generation + 1}`;
    const battle = new BattleRuntime({ ...definition,
      entities: [{ ...owner, initialAgRatio: 0, initialEnergy: owner.energyMax! }, { ...enemy, natural: false }],
      opening: [
        { kind: 'counter', entity: owner.id, key: 'ica-generations', amount: generation, set: true },
        { kind: 'modifier', modifier: {
          id: 'test-energy-rate', key: 'test-energy-rate', name: '测试回能倍率', holder: owner.id, source: owner.id,
          resolved: [{ id: 'test-energy-rate/sp_rate', source: {
            instanceId: 'test-energy-rate', effectId: 'test-energy-rate', entity: owner.id,
          }, target: { entity: owner.id, stat: 'sp_rate' }, operation: 'add', value: 0.25, layer: 'convertible' }],
        } },
      ],
    });
    const { window } = battle.advance();
    battle.queueUltimate(owner.id, 'ultimate', window!.id);
    const next = battle.advance();
    expect(next.diagnostic).toBeUndefined();
    const gains = battle.history().filter(({ label }) => label === 'energyChanged').map(({ detail }) => detail as Fact)
      .filter(({ actor, gain }) => actor === ica && gain?.origin === 'talent');
    expect(gains).toHaveLength(1);
    expect(gains[0]).toMatchObject({ target: owner.id, gain: { amount, rateOwner: owner.id, scaling: 'base' } });
    expect(gains[0]!.amount).toBeCloseTo(amount * 1.444394015);
  });

  it('风堇 E1/E2 保留不可选队友的攻击后治疗与掉血加速，排除战斗事件', () => {
    const definition = createWaveOneDefinition();
    const owner = definition.entities.find(({ id }) => id === 'hyacine')!;
    const enemy = definition.entities.find(({ id }) => id === 'griffin')!;
    const ally = { ...owner, id: 'unselectable-ally', profile: 'fixture', slot: 2,
      selectable: false, occupiesFormation: false, natural: false };
    const field = { ...ally, id: 'ally-battle-event', slot: 3, battleEvent: true };
    const opening: Step[] = [
      { kind: 'modifier', modifier: {
        id: 'rain', source: owner.id, holder: owner.id, key: 'after-rain', name: '雨过天晴', stacks: 2,
      } },
      ...[ally, field].flatMap(({ id }): Step[] => [
        { kind: 'loseHp', source: enemy.id, target: id, amount: 500 },
        { kind: 'attack', attack: { actor: id, label: '测试攻击', category: 'basic', element: 'wind',
          hits: [{ targets: [enemy.id], flat: 100, crit: false }] } },
      ]),
    ];
    const battle = new BattleRuntime({ ...definition,
      entities: [{ ...owner, initialAgRatio: 0 }, ally, field, { ...enemy, natural: false }],
      profiles: [...definition.profiles, { id: 'fixture', skills: [] }],
      opening,
    });
    const snapshot = battle.advance();
    expect(snapshot.diagnostic).toBeUndefined();
    expect(snapshot.modifiers.filter(({ key }) => key === 'garden').map(({ holder }) => holder)).toEqual([ally.id]);
    const healed = battle.history().filter(({ label }) => label === 'healed').map(({ detail }) => detail as Fact);
    expect(healed.map(({ actor, target }) => [actor, target])).toEqual([[owner.id, ally.id]]);
  });

  it.each(['skill', 'ultimate'])('风堇的 %s 治疗可选忆灵并跳过不可选的德谬歌', (skill) => {
    const definition = createWaveOneDefinition();
    const owner = definition.entities.find(({ id }) => id === 'hyacine')!;
    const enemy = definition.entities.find(({ id }) => id === 'griffin')!;
    const dragon = { id: 'netherwing:1', name: '死龙', profile: 'test-servant', team: 'ally' as const,
      slot: 2, level: owner.level, stats: owner.stats, natural: false };
    const demiurge = { ...dragon, id: 'demiurge:1', name: '德谬歌', slot: 3, selectable: false, occupiesFormation: false };
    const battle = new BattleRuntime({ ...definition,
      entities: [{ ...owner, initialAgRatio: 0, initialEnergy: owner.energyMax! }, dragon, demiurge, { ...enemy, natural: false }],
      profiles: [...definition.profiles, { id: dragon.profile, skills: [] }],
      opening: [dragon, demiurge].map(({ id }) => ({ kind: 'loseHp', source: id, target: id, amount: 2000 })),
    });
    const input = battle.advance().window!;
    if (skill === 'ultimate') battle.queueUltimate(owner.id, skill, input.id);
    else battle.submit(input.id, skill);
    const snapshot = battle.advance();
    expect(snapshot.status, snapshot.diagnostic).toBe('waiting');
    const heals = battle.history().filter(({ kind, label, context }) => kind === 'event' && label === 'healed' &&
      context.actor === owner.id && context.skill === skill).map(({ detail }) => detail as Fact);
    expect(heals.find(({ target }) => target === dragon.id)?.amount).toBeGreaterThan(0);
    expect(heals.map(({ target }) => target)).toEqual([owner.id, dragon.id, 'ica:1']);
  });

  it('风堇与忆灵分别受击时各回一份能量，裸 Hit 不抢在死亡监听器前发放击杀回能', () => {
    const definition = createWaveOneDefinition();
    const hyacine = definition.entities.find(({ id }) => id === 'hyacine')!;
    const griffin = definition.entities.find(({ id }) => id === 'griffin')!;
    const state = new BattleState({
      ...definition,
      entities: [
        { ...hyacine, initialEnergy: 0 },
        { id: 'ica', name: '小伊卡', profile: 'ica', slot: 5, team: 'ally', level: hyacine.level,
          summoner: hyacine.id, energyOwner: 'summoner', natural: false,
          stats: { ...hyacine.stats, sp_rate: { mode: 'split', convertible: 0.3, converted: 0 } } },
        { ...griffin, stats: { ...griffin.stats, hp: { mode: 'split', white: 1000, convertible: 1000, converted: 0 } } },
      ],
    });
    const profiles = new Map(definition.profiles.map((profile) => [profile.id, profile]));
    const hit = { targets: ['hyacine', 'ica'], flat: 100, crit: false, energyOnHit: 10 } as const;
    const attack = { actor: griffin.id, label: '测试双目标受击', category: 'skill', element: 'fire', hits: [hit] } as const;
    resolveHit(state, profiles, attack, hit, 'hyacine', 'attack:1', 1, false, 'damage:1');
    const routed = resolveHit(state, profiles, attack, hit, 'ica', 'attack:1', 2, false, 'damage:2');
    expect(routed.facts).toContainEqual(expect.objectContaining({ kind: 'energyChanged', actor: 'ica', target: 'hyacine' }));
    expect(state.current().entities.get('hyacine')?.energy).toBeCloseTo(24.94394015, 8);
    expect(state.current().entities.get('ica')?.energy).toBe(0);
    const lethal = { targets: [griffin.id], flat: 10_000, crit: false } as const;
    const memosprite = { actor: 'ica', label: '忆灵技', category: 'extra', element: 'wind', hits: [lethal] } as const;
    resolveHit(state, profiles, memosprite, lethal, griffin.id, 'attack:2', 1, false, 'damage:3');
    expect(state.current().entities.get(griffin.id)?.hp).toBe(0);
    expect(state.current().entities.get('hyacine')?.energy).toBeCloseTo(24.94394015, 8);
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

it.each(['hyacine', 'sparkle'])('grants merit and energy without copying %s support skill', actor => {
  const scene = createWaveOneDefinition();
  const cerydra = data.players.find(player => player.id === 'cerydra')!;
  const use: Step = { kind: 'skillUse', use: { actor, skill: 'support', category: 'skill',
    execute: () => [{ kind: 'counter', entity: actor, key: 'uses', amount: 1 }] } };
  const prepare: Step[] = [
    { kind: 'compute', run: view => train(view, cerydra, actor) },
    { kind: 'modifier', modifier: { id: 'test:peerage', source: 'cerydra', key: 'peerage', name: '爵位', holder: actor } },
  ];
  const run = (steps: Step[]) => {
    const battle = new BattleRuntime({ ...scene, opening: [...prepare, ...steps] });
    expect(battle.advance().diagnostic).toBeUndefined();
    const snapshot = battle.checkpoint('checkpoint:system:opening')!.snapshot;
    return (id: string) => snapshot.entities.find(e => e.definition.id === id)!;
  };
  const before = run([])('cerydra');
  const after = run([use]);
  expect(after(actor).counters.uses).toBe(1);
  expect(after('cerydra').counters['military-charge']).toBe(before.counters['military-charge']! + 1);
  expect(after('cerydra').energy - before.energy).toBe(5);
});
