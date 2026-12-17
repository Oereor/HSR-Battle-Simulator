import { expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { BattleRuntime } from '../../src/battle/runtime.js';
import { punchline } from '../../src/battle/profiles/elation.js';
import { pamKingDecision, pamKingProfile } from '../../src/battle/profiles/pam-king.js';
import type { EnemyData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, EntityDefinition } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const boss = scene.waves[1]!.enemies[0] as EnemyData;
const split = (value: number, white = false) => ({ mode: 'split' as const, ...(white ? { white: value } : {}), convertible: value, converted: 0 });
it.each([
  [1, 1, false, 1, 2], [1, 2, true, 1, 2], [1, 2, false, 3, 3], [1, 3, false, 1, 4],
  [1, 4, true, 1, 4], [1, 4, false, 2, 3], [2, 1, false, 4, 2], [2, 2, true, 1, 2],
  [2, 2, false, 2, 3], [2, 3, false, 2, 4], [2, 4, true, 2, 4], [2, 4, false, 5, 5],
  [2, 5, false, 6, 6], [2, 6, true, 1, 8], [2, 6, false, 1, 7], [2, 7, false, 4, 8],
  [2, 8, false, 2, 3],
] as const)('帕姆王阶段 %i AIFlag %i（second=%s）匹配原生技能与下一标志 %i/%i', (phase, flag, second, skill, next) => {
  expect(pamKingDecision(phase, flag, second)).toEqual([skill, next]);
});

function unit(id: string, slot: number, team: 'ally' | 'enemy', hp: number, spd: number): EntityDefinition {
  return { id, name: id, team, slot, profile: id, level: 80, natural: team === 'ally',
    stats: { hp: split(hp, true), atk: split(100, true), def: split(100, true), spd: split(spd, true),
      crit_rate: split(0), crit_dmg: split(0) } };
}

function scenario(category: 'basic' | 'skill'): BattleDefinition {
  const enemies = ['pam-king', 'target-2'].map((id, index) => id === boss.id
    ? { id: boss.id, name: boss.name, team: 'enemy' as const, slot: index + 1, profile: boss.id, level: boss.level,
      natural: false, initialAgRatio: 1, elite: true, stats: { hp: split(1_000_000, true), atk: split(100, true),
        def: split(100, true), spd: split(20, true), crit_rate: split(0), crit_dmg: split(0) } }
    : unit(id, index + 1, 'enemy', 1_000_000, 20));
  return { id: 'pam-labor', version: '1', points: 0, pointLimit: 5,
    entities: [unit('hero', 1, 'ally', 100_000, 900), ...enemies],
    profiles: [pamKingProfile(boss), ...enemies.filter(e => e.profile !== boss.id).map(e => ({ id: e.profile, skills: [] })),
      { id: 'hero', skills: [{ id: 'basic', name: '普攻', category, plan: () => [{ kind: 'attack', attack: {
        actor: 'hero', label: '普攻', category, element: 'quantum', hits: [{ targets: enemies.map(e => e.id), flat: 1, crit: false }],
      } }] }] }],
    opening: [{ kind: 'modifier', modifier: { id: 'labor', key: 'MCommon_Pam_ElationControl', name: '劳动最快乐！',
      source: boss.id, holder: 'hero' } },
    ],
  };
}

it('劳动状态下普攻对本次攻击的所有目标追加真伤，笑点按攻击事件只增加一次', () => {
  const battle = new BattleRuntime(scenario('basic'));
  const start = continuePostActions(battle);
  const before = new Map(start.entities.filter(e => e.definition.team === 'enemy').map(e => [e.definition.id, e.hp]));
  battle.submit(start.window!.id, 'basic');
  const after = continuePostActions(battle);
  for (const target of ['pam-king', 'target-2']) {
    expect(before.get(target)! - after.entities.find(e => e.definition.id === target)!.hp).toBeGreaterThan(20_000);
  }
  expect(after.fieldResources?.[punchline]).toBe(5);
});

it('劳动状态下战技回复战技点一次', () => {
  const battle = new BattleRuntime({ ...scenario('skill'), points: 0 });
  const start = continuePostActions(battle);
  battle.submit(start.window!.id, 'basic');
  expect(continuePostActions(battle).points).toBe(1);
});
