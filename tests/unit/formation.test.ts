import { describe, expect, it } from 'vitest';
import { availableEnemySlots, formationNeighbors, formationOccupants, formationPosition, formationTargets } from '../../src/battle/formation.js';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { FULL_AG } from '../../src/battle/timeline.js';
import { options } from '../../src/battle/profiles/queries.js';
import { chooseLivingEnemy } from '../../src/battle/profiles/skill-steps.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createWaveOneDefinition } from '../../src/battle/scene.js';
import { BattleState } from '../../src/battle/state.js';
import type { WaveOneData } from '../../src/battle/scene-types.js';
import type { EntityState } from '../../src/battle/types.js';

const data = waveOne as WaveOneData;

function ids(entities: readonly EntityState[]): string[] {
  return entities.map(({ definition }) => definition.id);
}

function reinforce(state: BattleState) {
  const sweep = createWaveOneDefinition().profiles.find(({ id }) => id === 'griffin')!.skills.find(({ id }) => id === '402301002')!;
  const steps = sweep.plan(state.view(), 'griffin');
  expect(steps.find(({ kind }) => kind === 'attack')).toBeDefined();
  const batch = steps.find(({ kind }) => kind === 'batch');
  const facts = batch?.kind === 'batch' ? state.effects('狮鹫横扫前召唤', batch.effects) : [];
  return {
    row: formationOccupants(state.view().entities, 'enemy'),
    spawned: facts.filter(({ kind }) => kind === 'entitySpawned').map(({ target }) => target!),
    died: facts.filter(({ kind }) => kind === 'entityDied').map(({ target }) => target!),
  };
}

describe('战术站位', () => {
  it('按画面方向查询目标，玩家槽位、实体遍历和两侧的物理方向各自独立', () => {
    const definition = createWaveOneDefinition();
    const entities = new BattleState(definition).view().entities.toReversed();
    expect(ids(formationTargets(entities, 'ally', 'leftToRight'))).toEqual(['hyacine', 'cerydra', 'sparkle', 'archer']);
    expect(ids(formationTargets(entities, 'ally', 'rightToLeft'))).toEqual(['archer', 'sparkle', 'cerydra', 'hyacine']);
    expect(ids(formationTargets(entities, 'enemy', 'leftToRight'))).toEqual(['unicorn', 'griffin']);
    expect(ids(formationTargets(entities, 'enemy', 'rightToLeft'))).toEqual(['griffin', 'unicorn']);

    const assigned = entities.map((entity) => entity.definition.id === 'archer'
      ? { ...entity, definition: { ...entity.definition, position: -10 } }
      : entity);
    expect(ids(formationTargets(assigned, 'ally', 'leftToRight'))).toEqual(['archer', 'hyacine', 'cerydra', 'sparkle']);
    expect(ids(formationNeighbors(assigned, 'ally', 'hyacine'))).toEqual(['archer', 'cerydra']);
    expect(ids(formationNeighbors(assigned, 'ally', 'archer'))).toEqual(['hyacine']);
  });

  it('横扫候选跳过不可选站位，邻位查询保留原地阵亡和不可选实体的占位', () => {
    const definition = createWaveOneDefinition();
    const entities = new BattleState(definition).view().entities.map((entity) => {
      if (entity.definition.id === 'cerydra') return { ...entity, hp: 0, lifecycle: 'dead' as const };
      if (entity.definition.id === 'archer') return { ...entity, definition: { ...entity.definition, selectable: false } };
      return entity;
    });
    expect(ids(formationTargets(entities, 'ally', 'leftToRight'))).toEqual(['hyacine', 'sparkle']);
    expect(ids(formationOccupants(entities, 'ally'))).toEqual(['hyacine', 'cerydra', 'sparkle', 'archer']);
    expect(ids(formationNeighbors(entities, 'ally', 'hyacine'))).toEqual([]);
    expect(ids(formationNeighbors(entities, 'ally', 'sparkle'))).toEqual([]);

    const afterDeparture = entities.map((entity) => entity.definition.id === 'cerydra'
      ? { ...entity, lifecycle: 'departed' as const, departed: true }
      : entity);
    expect(ids(formationNeighbors(afterDeparture, 'ally', 'hyacine'))).toEqual(['sparkle']);
  });

  it.each([2, 4])('风堇在 %i 号位时小伊卡出现在她的画面右侧且独立可选', (ownerSlot) => {
    const definition = createWaveOneDefinition();
    const battle = new BattleRuntime({
      ...definition, opening: [],
      entities: definition.entities.map((entity) => {
        const isOwner = entity.id === 'hyacine';
        const slot = isOwner ? ownerSlot : entity.team === 'ally' && entity.slot === ownerSlot ? 4 : entity.slot;
        return { ...entity, slot, natural: isOwner };
      }),
    }, { mode: 'seeded', seed: 1 });
    const { window } = battle.advance();
    if (!window) throw new Error('测试缺少风堇技能选择');
    battle.submit(window.id, 'skill');
    const { entities } = battle.advance();
    const row = formationTargets(entities, 'ally', 'leftToRight');
    const ownerIndex = row.findIndex(({ definition }) => definition.id === 'hyacine');
    const ica = row[ownerIndex + 1];
    expect(ica?.definition.profile).toBe('ica');
    expect(ica?.definition.occupiesAfterDeath).toBe(false);
    if (!ica) throw new Error('召唤后缺少小伊卡');
    const dead = entities.map((entity) => entity.definition.id === ica.definition.id
      ? { ...entity, hp: 0, lifecycle: 'dead' as const } : entity);
    expect(ids(formationOccupants(dead, 'ally'))).not.toContain(ica.definition.id);
  });

  it('首波两只精英以相反方向取前三个合资格目标', () => {
    const definition = createWaveOneDefinition();
    const entities = definition.entities.map((entity) => {
      if (entity.id === 'archer') return { ...entity, position: -10 };
      if (entity.id === 'hyacine') return { ...entity, position: -2 };
      return entity;
    });
    const view = new BattleState({ ...definition, entities }).view();
    const cases = [
      ['griffin', '402301002', ['archer', 'cerydra', 'sparkle']],
      ['unicorn', '402302002', ['hyacine', 'sparkle', 'cerydra']],
    ] as const;
    for (const [actor, skillId, expected] of cases) {
      const profile = entities.find(({ id }) => id === actor)?.profile;
      const skill = definition.profiles.find(({ id }) => id === profile)?.skills.find(({ id }) => id === skillId);
      const step = skill?.plan(view, actor).find((step) => step.kind === 'attack');
      expect(step?.attack.hits.map(({ targets }) => targets)).toEqual(expected.map((id) => [id]));
    }
  });

  it('阵亡敌人释放相邻站位，不可选的存活敌人仍占位置和容量', () => {
    const definition = createWaveOneDefinition();
    const enemy = definition.entities.find(({ id }) => id === 'unicorn')!;
    const distant = { ...enemy, id: 'distant', slot: 3 };
    const state = new BattleState({ ...definition, entities: [...definition.entities, distant] });
    const { enemyCapacity } = state.view();
    state.effects('狮鹫阵亡', [{ kind: 'loseHp', source: 'archer', target: 'griffin', amount: 1e9 }]);
    const afterDeath = state.view().entities;
    expect(afterDeath.find(({ definition }) => definition.id === 'griffin')?.hp).toBe(0);
    expect(ids(formationOccupants(afterDeath, 'enemy'))).toEqual(['unicorn', 'distant']);
    expect(ids(formationNeighbors(afterDeath, 'enemy', 'unicorn'))).toEqual(['distant']);
    expect(availableEnemySlots(afterDeath, enemyCapacity)).toBe(3);
    const untargetable = afterDeath.map((entry) => entry.definition.id === 'distant'
      ? { ...entry, definition: { ...entry.definition, selectable: false } }
      : entry);
    expect(availableEnemySlots(untargetable, enemyCapacity)).toBe(3);
    expect(ids(formationTargets(untargetable, 'enemy', 'leftToRight'))).toEqual(['unicorn']);
    expect(ids(formationNeighbors(untargetable, 'enemy', 'unicorn'))).toEqual([]);
  });

  it('替换铁鹰时计入已确定释放、已阵亡和已离场的位置', () => {
    const definition = createWaveOneDefinition();
    const state = new BattleState(definition);
    const first = reinforce(state);
    const [left, right, outerLeft] = first.spawned;
    state.effects('旧鹰阵亡及离场', [
      { kind: 'loseHp', source: 'archer', target: left!, amount: 1e9 },
      { kind: 'depart', entity: right!, reason: 'fixture' },
    ]);
    const second = reinforce(state);
    expect(first.spawned).toEqual([1, 2, 3].map((index) => `griffin:eagle:1:${index}`));
    expect(second.spawned).toEqual([1, 2, 3].map((index) => `griffin:eagle:2:${index}`));
    expect(second.died).toEqual([outerLeft]);
    expect(ids(second.row)).toEqual([
      'griffin:eagle:2:3', 'griffin:eagle:2:1', 'unicorn', 'griffin', 'griffin:eagle:2:2',
    ]);
    const positions = (row: readonly EntityState[]) => row.map(({ definition }) => formationPosition(definition));
    expect(positions(second.row)).toEqual(positions(first.row));
    expect(state.view().entities.filter(({ definition, hp }) => definition.id.startsWith('griffin:eagle:1:') && hp === 0))
      .toHaveLength(3);
    const griffin = data.enemies.find(({ id }) => id === 'griffin')!;
    const ag = new Map(second.row.map(({ definition, ag }) => [definition.id, ag]));
    expect(second.spawned.map((id) => ag.get(id))).toEqual(griffin.skills['402301002']!.params.slice(1, 4).map((ratio) => ratio * FULL_AG));
    expect(state.current().timeline.project().flatMap(({ actions }) => actions).filter(({ entity }) => entity.startsWith('griffin:eagle:'))
      .map(({ entity }) => entity).sort()).toEqual(second.spawned);
    expect(reinforce(state).died).toEqual(second.spawned);
  });

  it.each([[2, 1], [3, 0]] as const)('照常横扫，%i 个其他敌人占位时只召唤 %i 只铁鹰', (extra, expected) => {
    const definition = createWaveOneDefinition();
    const blockers = [
      { ...enemyDefinition(data.summon, 3, 'other-summoner-eagle', 'unicorn'), selectable: false },
      { ...enemyDefinition(data.summon, 4, 'griffin-other-effect', 'griffin') },
      enemyDefinition(data.summon, 5, 'other'),
    ].slice(0, extra);
    const state = new BattleState({ ...definition, entities: [...definition.entities, ...blockers] });
    const result = reinforce(state);
    expect(result.row).toHaveLength(5);
    expect(result.spawned).toHaveLength(expected);
    expect(result.died).toEqual([]);
    expect(ids(result.row)).toEqual(expect.arrayContaining(blockers.map(({ id }) => id)));
    expect(state.view().entities.find(({ definition }) => definition.id === 'griffin')?.counters['eagleGeneration'])
      .toBe(expected ? 1 : undefined);
  });

  it('普通敌人阵亡后可按原有四个位置和参数补满', () => {
    const state = new BattleState(createWaveOneDefinition());
    state.effects('天马阵亡', [{ kind: 'loseHp', source: 'archer', target: 'unicorn', amount: 1e9 }]);
    const result = reinforce(state);
    expect(ids(result.row)).toEqual(['griffin:eagle:1:3', 'griffin:eagle:1:1', 'griffin', 'griffin:eagle:1:2', 'griffin:eagle:1:4']);
    expect(result.row.map(({ definition }) => formationPosition(definition))).toEqual([0, 2, 4, 6, 8]);
    const rightmost = result.row.at(-1)!;
    const griffin = data.enemies.find(({ id }) => id === 'griffin')!;
    expect(rightmost.ag).toBe(griffin.skills['402301002']!.params[4]! * FULL_AG);
    const targets = ['griffin', ...result.spawned];
    expect(options(state.view(), 'enemy').map(({ id }) => id)).toEqual(targets);
  });

  it('普通选敌与重选都排除存活但不可选的敌人', () => {
    const definition = createWaveOneDefinition();
    const state = new BattleState({ ...definition, entities: definition.entities.map((unit) =>
      unit.id === 'unicorn' ? { ...unit, selectable: false } : unit) });
    expect(options(state.view(), 'enemy').map(({ id }) => id)).toEqual(['griffin']);
    const retarget = chooseLivingEnemy('unicorn', '重选', () => []);
    if (retarget.kind !== 'compute') throw new Error('目标重选须在执行时求值');
    const choice = retarget.run(state.view())[0];
    expect(choice?.kind).toBe('choose');
    if (choice?.kind === 'choose') expect(choice.options(state.view()).map(({ id }) => id)).toEqual(['griffin']);
  });
});
