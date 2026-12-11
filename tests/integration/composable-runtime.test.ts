import { expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition } from '../../src/index.js';
import type { BattleDefinition, EntityDefinition } from '../../src/battle/types.js';

const seed = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });

function unit(id: string, team: EntityDefinition['team'], hp: number): EntityDefinition {
  return { id, profile: id, name: id, team, slot: 1, level: 80, natural: team === 'ally',
    stats: { hp: seed(hp), atk: seed(100), def: seed(100), spd: seed(100) } };
}

it('锁定记忆队的开场来源及实际入场结算', () => {
  const battle = new BattleRuntime(createScenarioDefinition('remembrance-moc'), { mode: 'observed' });
  const state = battle.advance();
  expect(state.status).toBe('waiting');
  expect(state.entities.filter(({ definition }) => definition.team === 'ally' && !definition.summoner)
    .map(({ definition, hp }) => [definition.id, Math.trunc(hp)])).toEqual([
    ['castorice', 10338], ['evernight', 9199], ['hyacine', 5972], ['cyrene', 6755],
  ]);
  expect(state.entities.find(({ definition }) => definition.id === 'evernight')?.counters.memoria).toBe(14);
  expect(battle.inspectEntity('cyrene').resources.find(resource => resource.name === '追忆')?.value).toBe(6);
});

it('波次与阶段提交使用独立检查点，并保留旧实体历史及回放身份', () => {
  const ally = unit('ally', 'ally', 100);
  const first = unit('first', 'enemy', 50);
  const boss = { ...unit('boss', 'enemy', 60), phaseHp: [120] };
  const definition: BattleDefinition = {
    id: 'waves', version: '1', entities: [ally, first], opening: [], points: 0, pointLimit: 5,
    nextWaves: [{ entities: [boss] }], stopAfterPhase: { wave: 2, entity: boss.id, phase: 2 },
    profiles: [
      { id: ally.id, skills: [{ id: 'strike', name: 'strike', category: 'basic', plan: view => [{
        kind: 'attack', attack: { actor: ally.id, label: 'strike', category: 'basic', element: 'ice',
          hits: [{ targets: view.entities.filter(entity => entity.definition.team === 'enemy' && entity.hp > 0)
            .map(entity => entity.definition.id), flat: 1000, crit: false }],
        },
      }] }] },
      { id: first.id, skills: [] },
      { id: boss.id, skills: [], listeners: () => [{
        kind: 'phaseStarted', run: () => [{ kind: 'counter', entity: boss.id, key: 'initialized', amount: 1 }],
      }] },
    ],
  };
  const battle = new BattleRuntime(definition);
  const opening = battle.advance();
  battle.submit(opening.window!.id, 'strike');
  const second = battle.advance();
  expect(second).toMatchObject({ wave: 2, phase: 1 });
  battle.submit(second.window!.id, 'strike');
  const terminal = battle.advance();
  expect(terminal).toMatchObject({ status: 'scenarioCompleted', wave: 2, phase: 2 });
  expect(battle.checkpoint('checkpoint:system:opening')?.snapshot).toMatchObject({ wave: 1 });
  expect(battle.inspectEntity('first', 'checkpoint:system:opening').entity.hp).toBe(50);
  const phase = battle.checkpoint('checkpoint:system:wave:2:phase:boss:2');
  expect(phase?.snapshot.entities.find(entity => entity.definition.id === 'boss'))
    .toMatchObject({ hp: 120, phase: 2, counters: { initialized: 1 } });
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(terminal);
});

it('由命中后的独立真伤触发阈值时，在原攻击边界执行请求', () => {
  const ally = unit('ally', 'ally', 100);
  const boss = unit('boss', 'enemy', 400);
  const battle = new BattleRuntime({
    id: 'threshold', version: '1', entities: [ally, boss], opening: [], points: 0, pointLimit: 5,
    profiles: [{
      id: 'ally',
      skills: [{ id: 'attack', name: '攻击', category: 'basic', plan: () => [{
        kind: 'attack', attack: { actor: 'ally', label: '攻击', category: 'basic', element: 'ice',
          hits: [{ targets: ['boss'], flat: 100, crit: false }] },
      }] }],
      afterDamage: () => [{
        kind: 'attack', attack: { actor: 'ally', label: '后置真伤', category: 'extra', element: 'ice',
          damageKind: 'additional', trueDamage: true, hits: [{ targets: ['boss'], flat: 100, crit: false }] },
      }],
    }, {
      id: 'boss', skills: [], listeners: () => [{
        kind: 'hpChanged', run(event, view) {
          const boss = view.entities.find(actor => actor.definition.id === 'boss')!;
          const root = event.context?.rootAttack;
          if (event.target !== 'boss' || event.hp?.before === undefined || event.hp.before < 250 ||
              boss.hp >= 250 || root === undefined) return [];
          return [{ kind: 'enqueue', request: { actor: 'boss', kind: 'ability', label: '阈值', phase: { afterAttack: root },
            steps: [{ kind: 'counter', entity: 'boss', key: 'triggered', amount: 1 }] } }];
        },
      }],
    }],
  });
  const start = battle.advance();
  battle.submit(start.window!.id, 'attack');
  expect(battle.advance().entities.find(actor => actor.definition.id === 'boss')?.counters.triggered).toBe(1);
  expect(battle.snapshot().requests).toHaveLength(0);
});
