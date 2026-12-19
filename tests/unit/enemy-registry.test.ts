import { describe, expect, it } from 'vitest';
import acheron from '../../src/battle/data/acheron-moc.json' with { type: 'json' };
import elation from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { bindEnemyWave, EnemyBindingError, type EnemyOccurrence } from '../../src/battle/enemy-registry.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { EnemyData, WaveOneData } from '../../src/battle/scene-types.js';
import type { EntityDefinition, EntityProfile } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const { enemies, summon } = waveOne as WaveOneData;
const griffin = enemies.find(enemy => enemy.monsterId === 402301001)!;
const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const ally: EntityDefinition = { id: 'test', name: '测试', slot: 1, level: 80, team: 'ally', profile: 'test',
  stats: { hp: white(1e8), atk: white(1000), def: white(1000), spd: white(80) } };
const wait: EntityProfile = { id: 'test',
  skills: [{ id: 'wait', name: '等待', category: 'basic', plan: () => [] }] };

function twoGriffins(): EnemyOccurrence[] {
  return [
    { id: 'right', slot: 4, data: { ...griffin, hp: griffin.hp / 2, spd: griffin.spd / 2 },
      relations: { summons: ['right-eagle'] } },
    { id: 'left', slot: 1, data: griffin, relations: { summons: ['left-eagle'] } },
    { id: 'right-eagle', data: { ...summon, hp: summon.hp / 2 } },
    { id: 'left-eagle', data: summon },
  ];
}

describe('敌方 occurrence 绑定', () => {
  it('按显式站位装配同种变体，交叉波次使用独立的实体和 Profile', () => {
    const occurrences = twoGriffins();
    const a = bindEnemyWave(occurrences, { namespace: 'first' });
    const reordered = bindEnemyWave(occurrences.toReversed(), { namespace: 'first' });
    const b = bindEnemyWave(occurrences, { namespace: 'second' });
    expect(a.entities).toEqual(reordered.entities);
    expect(a.profiles.map(p => [p.id, p.inputKey])).toEqual(reordered.profiles.map(p => [p.id, p.inputKey]));
    expect(a.entities.map(e => [e.enemyOccurrence, e.slot])).toEqual([['left', 1], ['right', 4]]);
    expect(a.entities.map(e => e.stats.hp)).toEqual([white(griffin.hp), white(griffin.hp / 2)]);
    expect(a.entities.every(e => e.id !== e.profile && a.profiles.some(p => p.id === e.profile))).toBe(true);
    expect(b.profiles.some(p => a.profiles.some(first => first.id === p.id))).toBe(false);
  });

  it('两个狮鹫各自产生同种铁鹰，召唤上下文、清理来源和代次独立', () => {
    const capacity = 7;
    const wave = bindEnemyWave(twoGriffins(), { namespace: 'double', enemyCapacity: capacity });
    const battle = new BattleRuntime({
      id: 'double', version: 'test', points: 3, pointLimit: 5, enemyCapacity: capacity,
      entities: [ally, ...wave.entities], profiles: [wait, ...wave.profiles], opening: wave.opening,
    }, { seed: 42, mode: 'seeded' });
    const [left, right] = wave.entities;
    for (let i = 0; i < 40; i++) {
      const snapshot = continuePostActions(battle);
      expect(snapshot.diagnostic).toBeUndefined();
      const eagles = snapshot.entities.filter(e => e.hp && e.definition.summonSource);
      if (eagles.some(e => e.definition.summonSource === right!.id)) {
        for (const [owner, hp] of [[left!, summon.hp], [right!, summon.hp / 2]] as const) {
          const owned = eagles.filter(e => e.definition.summonSource === owner.id);
          expect(owned.length).toBeGreaterThan(0);
          for (const eagle of owned) {
            expect(eagle.maxHp).toBeCloseTo(hp);
            expect(eagle.definition.summoner).toBe(owner.id);
            expect(eagle.definition.summonGeneration).toBe(1);
          }
        }
        expect(new Set(eagles.map(e => e.definition.profile)).size).toBe(2);
        return;
      }
      const window = snapshot.window!;
      battle.submit(window.id, window.options[0]!.id);
    }
    throw new Error('两个召唤者没有在同波分别生成铁鹰');
  });

  it('末敌分裂保留召唤来源，但不因来源已死亡而清理', () => {
    const fixture = elation.waves[0]!;
    const origin = (fixture.enemies as EnemyData[]).find(enemy => enemy.monsterId === 5023010)!;
    const first = (fixture.summons as EnemyData[]).find(enemy => enemy.monsterId === 5023011)!;
    const last = (fixture.summons as EnemyData[]).find(enemy => enemy.monsterId === 5023012)!;
    const wave = bindEnemyWave([
      { id: origin.id, slot: 1, data: origin, relations: { summons: [first.id] } },
      { id: first.id, data: first, relations: { summons: [last.id] } },
      { id: last.id, data: last },
    ], { namespace: 'fission' });
    const source = wave.entities[0]!;
    const attacker: EntityProfile = { id: ally.profile, skills: [{
      id: 'hit', name: '测试伤害', category: 'basic', plan: () => [{
        kind: 'attack', attack: { actor: ally.id, label: '测试伤害', category: 'basic', element: 'physical', trueDamage: true,
          hits: [{ targets: [source.id], flat: 1e8 }] },
      }],
    }] };
    const battle = new BattleRuntime({
      id: 'fission', version: 'test', points: 3, pointLimit: 5, enemyCapacity: 5,
      entities: [{ ...ally, stats: { ...ally.stats, spd: white(900) } }, ...wave.entities],
      profiles: [attacker, ...wave.profiles], opening: wave.opening, nextWaves: [],
    });
    const window = continuePostActions(battle).window!;
    battle.submit(window.id, 'hit');
    const snapshot = continuePostActions(battle);
    const children = snapshot.entities.filter(e => e.hp && e.definition.summonSource === source.id);
    expect(children).toHaveLength(2);
    expect(children.every(e => e.definition.summoner === undefined && e.definition.summonGeneration === 1)).toBe(true);
    expect(snapshot.status).not.toBe('victory');
  });

  it('共享 HP 的隐藏主池与在场代理在重排后仍保有独立的关联', () => {
    const fixture = acheron.waves[1]!;
    const boss = (fixture.enemies as EnemyData[]).find(enemy => enemy.monsterId === 4014020)!;
    const proxyData = (fixture.summons as EnemyData[]).find(enemy => enemy.monsterId === 4014012)!;
    const conquest = (fixture.summons as EnemyData[]).find(enemy => enemy.monsterId === 4012060)!;
    const occurrences: readonly EnemyOccurrence[] = [
      { id: boss.id, slot: 3, data: boss, relations: { proxy: proxyData.id, summons: [conquest.id] } },
      { id: proxyData.id, slot: 3, data: proxyData,
        relations: { hpOwner: boss.id, actionFollower: { entity: boss.id, interval: 2 } } },
      { id: conquest.id, data: conquest },
    ];
    const wave = bindEnemyWave(occurrences.toReversed(), { namespace: 'hearse' });
    const controller = wave.entities.find(e => e.occupiesFormation === false)!;
    const proxy = wave.entities.find(e => e.hpOwner)!;
    expect(controller.selectable).toBe(false);
    expect(proxy.slot).toBe(3);
    expect(proxy.hpOwner).toBe(controller.id);
    expect(proxy.actionFollower).toEqual({ entity: controller.id, interval: 2 });
    const bad = occurrences.map(occurrence => occurrence.id === 'nikadory'
      ? { ...occurrence, relations: { ...occurrence.relations, hpOwner: occurrence.id } } : occurrence);
    expect(() => bindEnemyWave(bad)).toThrow(EnemyBindingError);
  });
});
