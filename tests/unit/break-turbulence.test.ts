import { expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import data from '../../src/battle/data/break-moc.json' with { type: 'json' };
import type { EnemyData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, GameplaySkillType, Step } from '../../src/battle/types.js';
import { createBreakTurbulence, turbulenceCount } from '../../src/battle/profiles/break-turbulence.js';
import { enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { elationOpening, neutralProfile, punchline } from '../../src/battle/profiles/elation.js';

const enemies = data.waves.flatMap(w => [...w.enemies, ...w.summons]) as EnemyData[];
const byId = (id: string) => enemies.find(e => e.id === id)!;
const owner = 'tester';
const basic = (gameplayType: GameplaySkillType = 'basic', steps: Step[] = []): Step => ({
  kind: 'skillUse', use: { actor: owner, category: 'basic', skill: 'enhanced', gameplayType, execute: () => steps },
});

function fixture(steps: Step[], targets: string[], speed = 50): BattleDefinition {
  const field = createBreakTurbulence(data.turbulence, enemies);
  const player: EntityDefinition = {
    id: owner, profile: owner, team: 'ally', name: '我方', level: 80, slot: 1,
    stats: { hp: { mode: 'total', effective: 1000 }, spd: { mode: 'total', effective: speed } },
  };
  return {
    id: 'turbulence-30150', version: '1', points: 3, pointLimit: 5,
    entities: [player, ...targets.map((id, i) => ({ ...enemyDefinition(byId(id), i + 1, id + '-instance'), natural: false }))],
    profiles: [field.profile, { id: player.id, skills: [{ id: 'idle', name: '等待', category: 'basic', plan: () => [] }] },
      ...enemies.map(e => ({ id: e.id, skills: [] }))],
    opening: [...field.opening, ...steps], fieldListeners: field.listeners,
  };
}

function hits(runtime: BattleRuntime) {
  return runtime.history().filter(event => event.kind === 'damage').map(e => e.detail as DamageTrace);
}

it.each([0.75, 0.9])('共享阿哈在换轮同刻或稍后自然行动，场地反应不重置行动条 %s', ratio => {
  const base = fixture([], ['rocker']);
  const members = [{ actor: owner, skill: 'perform', priority: 1 }];
  const field = createBreakTurbulence(data.turbulence, enemies, neutralProfile(members));
  const definition: BattleDefinition = { ...base,
    entities: base.entities.map(e => e.id === owner ? { ...e, path: 'Elation' } : e),
    profiles: [field.profile, ...base.profiles.slice(1).map(p => p.id !== owner ? p : {
      ...p, skills: [...p.skills, { id: 'perform', name: '参演', category: 'elation' as const,
        insertOnly: true, plan: () => [] }],
    })],
    fieldListeners: field.listeners,
    opening: [...elationOpening(members, 40),
      { kind: 'advanceBatch', targets: [{ entity: 'aha', ratio: 1 - ratio }] },
      ...field.opening, basic(), { kind: 'fieldResource', key: punchline, amount: 9 }],
  };
  const runtime = new BattleRuntime(definition);
  const state = runtime.advance();
  expect(state.av, state.diagnostic).toBe(200);
  expect(state.entities.find(e => e.definition.id === 'aha')?.ag).toBe(10000 * ratio);
  expect(state.fieldResources).toMatchObject({ [turbulenceCount]: 0, [punchline]: 1 });
  expect(hits(runtime)).toHaveLength(1);
  const events = runtime.history().filter(e => e.kind === 'compoundCompleted' || e.kind === 'cycle');
  expect(events.map(e => e.kind)).toEqual(ratio === 0.75 ?
    ['compoundCompleted', 'cycle'] : ['cycle', 'compoundCompleted']);
  expect(state.modifiers.filter(m => m.stacks === 10)).toHaveLength(1);
  expect(BattleRuntime.replay(definition, runtime.exportReplay()).history()).toEqual(runtime.history());
});

it('区分普攻伤害与施放分类，多段普攻只加一层，附伤与战技不享受普攻增伤', () => {
  const targets = ['rocker-instance'];
  const attack = { actor: owner, label: '测试', element: 'fire', category: 'basic',
    hits: [{ targets, flat: 100, crit: false }, { targets, flat: 100, crit: false }] } as const;
  const runtime = new BattleRuntime(fixture([
    basic('basic', [{ kind: 'attack', attack }, { kind: 'attack', attack: { ...attack, damageKind: 'additional' } }]),
    basic('servant', [{ kind: 'attack', attack: { ...attack, category: 'skill' } }]),
  ], ['rocker'], 100));
  const state = runtime.advance();
  expect(state.diagnostic).toBeUndefined();
  expect(state.fieldResources?.[turbulenceCount]).toBe(1);
  expect(hits(runtime).map(d => d.result.boost.multiplier)).toEqual([1.5, 1.5, 1, 1, 1, 1]);
});

it('轮开始逐段选敌，以模板阶级和白值 HP 结算真伤，重放保持选敌与计数', () => {
  const ids = ['rocker', 'sam', 'sting'];
  const target = 'rocker-instance';
  const definition = fixture([basic(), basic(), basic(), { kind: 'modifier', modifier: {
    id: 'test-hp', key: 'test-hp', holder: target, name: '测试', source: owner,
    damageTaken: { vulnerabilities: 0.8 }, resolved: [{
      id: 'test-hp-boost', source: { instanceId: 'test-hp', effectId: 'test-hp' },
      target: { entity: target, stat: 'hp' }, operation: 'whiteRatio', layer: 'convertible', value: 0.5,
    }],
  } }], ids);
  const runtime = new BattleRuntime(definition, { mode: 'observed' });
  for (const [i, id] of ids.entries()) {
    const state = runtime.advance();
    expect(state.av).toBe(150);
    expect(state.window?.label, state.diagnostic).toBe(`记忆紊流·第 ${i + 1} 段`);
    runtime.submit(state.window!.id, id + '-instance');
  }
  const state = runtime.advance();
  expect(state.fieldResources?.[turbulenceCount]).toBe(0);
  const damage = hits(runtime);
  expect(damage.map(d => d.result.damage)).toEqual([
    byId('rocker').hp * 0.02, byId('sam').hp * 0.012, byId('sting').hp * 0.12,
  ]);
  expect(damage.map(d => d.hit)).toEqual([1, 2, 3]);
  expect(new Set(damage.map(d => d.attack)).size).toBe(1);
  expect(BattleRuntime.replay(definition, runtime.exportReplay()).history()).toEqual(runtime.history());
});

it('上限为 15 段，击杀后不再选中该目标，空计数不插入攻击', () => {
  const target = 'sting-instance';
  const runtime = new BattleRuntime(fixture([...Array.from({ length: 18 }, () => basic()),
    { kind: 'loseHp', source: owner, target, amount: byId('sting').hp - 1 }], ['sting', 'rocker']), { mode: 'observed' });
  const first = runtime.advance();
  expect(first.fieldResources?.[turbulenceCount]).toBe(15);
  runtime.submit(first.window!.id, target);
  const state = runtime.advance();
  expect(state.diagnostic).toBeUndefined();
  expect(hits(runtime).map(d => d.target)).toEqual([target, ...Array(14).fill('rocker-instance')]);
  expect(state.fieldResources?.[turbulenceCount]).toBe(0);
  const idle = new BattleRuntime(fixture([], ['rocker']));
  expect(idle.advance().cycle).toBe(1);
  expect(hits(idle)).toEqual([]);
});

it('普攻击杀清波后保留计数，第二波首个轮次结算后清空', () => {
  const definition = fixture([basic('basic', [{
    kind: 'fixedDamage', source: owner, target: 'rocker-instance', amount: byId('rocker').hp,
  }])], ['rocker']);
  const runtime = new BattleRuntime({ ...definition,
    nextWaves: [{ entities: [{ ...enemyDefinition(byId('sam'), 1), natural: false }] }],
  });
  const state = runtime.advance();
  expect(state.wave, state.diagnostic).toBe(2);
  expect(runtime.checkpoint('checkpoint:system:wave:2')!.snapshot.fieldResources?.[turbulenceCount]).toBe(1);
  expect(hits(runtime)[0]?.target).toBe('sam');
  expect(state.fieldResources?.[turbulenceCount]).toBe(0);
});
