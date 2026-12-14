import { expect, it } from 'vitest';
import scene from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { blackSamWave } from '../../src/battle/profiles/black-sam.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { EnemyData } from '../../src/battle/scene-types.js';
import type { BattleDamageTrace, EntityDefinition } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const wave = scene.waves[1]!;
const split = (white: number) => ({ mode: 'split' as const, ...(white ? { white } : {}), convertible: white, converted: 0 });
function battleDefinition(): import('../../src/battle/types.js').BattleDefinition {
  const sam = blackSamWave(wave.enemies as EnemyData[], wave.summons as EnemyData[]);
  const actor: EntityDefinition = { id: 'ally', profile: 'ally', slot: 1, level: 80, team: 'ally', name: '测试',
    energyMax: 100, stats: { hp: split(1e7), atk: split(1000), spd: split(100), def: split(1000),
      break_dmg: split(0), effect_res: split(0), crit_rate: split(0), break_efficiency: split(0) } };
  return { id: 'sam', version: '1', entities: [actor, ...sam.entities], profiles: [...sam.profiles,
    { id: 'ally', skills: [
      { id: 'clear', name: '清场', category: 'basic', plan: v => [{ kind: 'attack', attack: {
        actor: 'ally', label: '清场', category: 'basic', element: 'physical', trueDamage: true,
        hits: [{ targets: v.entities.filter(e => e.definition.profile === 'sting').map(e => e.definition.id), flat: 1e8 }],
      } }] },
      { id: 'wait', name: '等待', category: 'basic', plan: () => [] },
    ] }], opening: sam.opening, enemyCapacity: 5, points: 3, pointLimit: 5 };
}
function submit(b: BattleRuntime, option: string) {
  const s = continuePostActions(b);
  expect(s.window?.options.map(o => o.id), s.diagnostic ?? s.window?.label).toContain(option);
  b.submit(s.window!.id, option);
}

it('首次行动命中后第二动开启基因复制并选择天敌', () => {
  const b = new BattleRuntime(battleDefinition());
  submit(b, 'ally');
  const before = continuePostActions(b);
  expect(before.window?.label).toBe('选择天敌');
  expect(before.entities.filter(e => e.definition.summoner === 'sam')).toHaveLength(4);
  expect(before.entities[0]?.energy).toBe(10);
  submit(b, 'ally');
  const after = continuePostActions(b);
  expect(after.av).toBe(before.av);
  expect(after.active).toBe('ally');
  expect(b.inspect('ally').find(a => a.effective.ref.stat === 'break_dmg')?.effective.value).toBe(2);
  expect(after.queue.find(a => a.entity === 'sam')?.effectiveSpeed).toBeCloseTo(285.12);
  expect(BattleRuntime.replay(battleDefinition(), b.exportReplay()).snapshot()).toEqual(after);
});

it('四虫死亡独立结算蛰亡语，最后一只离场时解除基因复制并触发韧性倒计时', () => {
  const b = new BattleRuntime(battleDefinition());
  submit(b, 'ally');
  submit(b, 'ally');
  submit(b, 'clear');
  const s = continuePostActions(b);
  expect(s.diagnostic).toBeUndefined();
  expect(s.entities.find(e => e.definition.id === 'sam')).toMatchObject({ weaknessBroken: true, toughness: 0 });
  expect(s.modifiers.some(m => m.key === 'gene-replication' || m.key === 'natural-enemy')).toBe(false);
  expect(s.modifiers.find(m => m.key === 'sting-vulnerability')?.stacks).toBe(4);
  const damage = b.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
  expect(damage.filter(d => d.target === 'sam' && d.kind === 'regular')).toHaveLength(4);
  expect(damage.filter(d => d.kind === 'break')).toMatchObject([{ actor: 'sam', target: 'sam', origin: { breakEffect: 0 } }]);
});

it('旋覆甲壳按攻击限制侵蚀量，荒潮到临先恢复再造成群攻伤害', () => {
  const def = battleDefinition();
  const max = wave.enemies[0]!.hp;
  const b = new BattleRuntime({ ...def, opening: [
    { kind: 'attack', attack: { actor: 'ally', label: '两段', element: 'physical', category: 'basic', trueDamage: true,
      hits: [0.02, 0.03].map(ratio => ({ targets: ['sam'], flat: max * ratio, crit: false })) } },
    { kind: 'counter', entity: 'sam', key: 'sam-ai', amount: 7, set: true },
  ] });
  const state = continuePostActions(b);
  expect(state.diagnostic).toBeUndefined();
  expect(state.entities.find(e => e.definition.id === 'sam')?.hp).toBeCloseTo(max * 0.96);
  const trace = b.history();
  const heal = trace.findIndex(e => e.kind === 'event' && e.label === 'healed');
  expect(heal).toBeGreaterThan(0);
  expect(trace.findIndex(e => e.kind === 'damage' && (e.detail as BattleDamageTrace).actor === 'sam')).toBeGreaterThan(heal);
});
