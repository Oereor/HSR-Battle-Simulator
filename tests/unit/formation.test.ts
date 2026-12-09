import { describe, expect, it } from 'vitest';
import { formationNeighbors, formationOccupants, formationPosition, formationTargets } from '../../src/battle/formation.js';
import { chooseLivingEnemy, options } from '../../src/battle/profiles/allies/shared.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createWaveOneDefinition } from '../../src/battle/scene.js';
import { BattleState } from '../../src/battle/state.js';
import type { EntityState } from '../../src/battle/types.js';

function ids(entities: readonly EntityState[]): string[] {
  return entities.map(({ definition }) => definition.id);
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
      if (entity.definition.id === 'cerydra') return { ...entity, hp: 0 };
      if (entity.definition.id === 'archer') return { ...entity, definition: { ...entity.definition, selectable: false } };
      return entity;
    });
    expect(ids(formationTargets(entities, 'ally', 'leftToRight'))).toEqual(['hyacine', 'sparkle']);
    expect(ids(formationOccupants(entities, 'ally'))).toEqual(['hyacine', 'cerydra', 'sparkle', 'archer']);
    expect(ids(formationNeighbors(entities, 'ally', 'hyacine'))).toEqual([]);
    expect(ids(formationNeighbors(entities, 'ally', 'sparkle'))).toEqual([]);

    const afterDeparture = entities.map((entity) => entity.definition.id === 'cerydra'
      ? { ...entity, departed: true }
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
    const dead = entities.map((entity) => entity.definition.id === ica.definition.id ? { ...entity, hp: 0 } : entity);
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

  it('铁鹰替换后继续占据当前敌方阵线两端', () => {
    const definition = createWaveOneDefinition();
    const state = new BattleState(definition);
    const griffin = definition.entities.find(({ id }) => id === 'griffin');
    const sweep = definition.profiles.find(({ id }) => id === griffin?.profile)?.skills.find(({ id }) => id === '402301002');
    function reinforce() {
      const step = sweep?.plan(state.view(), 'griffin').find((step) => step.kind === 'batch');
      if (!step) throw new Error('测试缺少铁鹰召唤批次');
      state.effects('测试召唤铁鹰', step.effects);
      return formationOccupants(state.view().entities, 'enemy');
    }
    const first = reinforce();
    const second = reinforce();
    expect(ids(second)).toEqual([
      'griffin:eagle:2:3', 'griffin:eagle:2:1', 'unicorn', 'griffin', 'griffin:eagle:2:2', 'griffin:eagle:2:4',
    ]);
    const positions = (row: readonly EntityState[]) => row.map(({ definition }) => formationPosition(definition));
    expect(positions(second)).toEqual(positions(first));
    expect(state.view().entities.filter(({ definition, hp }) => definition.id.startsWith('griffin:eagle:1:') && hp === 0))
      .toHaveLength(4);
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
