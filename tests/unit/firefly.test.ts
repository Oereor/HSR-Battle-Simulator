import { expect, it } from 'vitest';
import data from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { fireflyDefinition } from '../../src/battle/profiles/allies/firefly.js';
import { composeBuild, ProfileRegistry } from '../../src/battle/composition.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, EntityDefinition } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const owner = 'pilot';
const build = { ...data.players[0] as PlayerData, id: owner };
const registry = new ProfileRegistry([fireflyDefinition]);

function scenario(energy = 0, count = 1, toughness = 60) {
  const { entity, profiles, opening } = composeBuild(registry, { build, slot: 1, initialEnergy: energy });
  const enemies = Array.from({ length: count }, (_, i): EntityDefinition => ({
    id: 'enemy' + i, team: 'enemy', name: '靶', level: 80, profile: 'enemy', natural: false, slot: i + 1,
    toughness, stats: { hp: { mode: 'total', effective: 1e7 }, def: { mode: 'split', white: 1000, convertible: 1000, converted: 0 },
      spd: { mode: 'total', effective: 100 } },
  }));
  return new BattleRuntime({ id: 'pilot', version: '1', points: 3, pointLimit: 5,
    entities: [entity, ...enemies], profiles: [{ ...profiles[0]!, behaviors: [] }, profiles[1]!, { id: 'enemy', skills: [] }],
    opening: opening({ actor: owner, kind: 'passive' }) });
}

function select(b: BattleRuntime, option: string) {
  const s = continuePostActions(b);
  expect(s.window?.options.map(o => o.id), s.diagnostic).toContain(option);
  b.submit(s.window!.id, option);
}
const hits = (b: BattleRuntime) => b.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);

it('单人流萤开场补能，普通战技扣血回能，下一次行动提前', () => {
  const b = scenario();
  const first = b.advance();
  expect(first.entities[0]?.energy).toBe(120);
  select(b, 'skill');
  select(b, 'enemy0');
  const next = continuePostActions(b);
  expect(next.entities[0]?.energy).toBe(240);
  expect(next.entities[0]?.hp).toBeCloseTo(first.entities[0]!.hp * 0.6);
  expect(next.points).toBe(2);
  expect(next.av).toBeCloseTo(first.av * 1.75);
  expect(hits(b).map(h => h.kind)).toEqual(['regular', 'regular']);
  expect(next.entities[1]?.toughness).toBe(60);
});

it('强化战技给主邻三体植入火弱点，独立结算五段、E1 和超击破', () => {
  const b = scenario(240, 3, 15);
  b.queueUltimate(owner, 'ultimate');
  select(b, 'enhancedSkill');
  select(b, 'enemy1');
  const s = continuePostActions(b);
  expect(s.points).toBe(3);
  expect(s.modifiers.filter(m => m.implant === 'fire')).toHaveLength(3);
  const damage = hits(b);
  expect(damage.filter(h => h.kind === 'regular')).toHaveLength(15);
  expect(damage.filter(h => h.kind === 'break')).toHaveLength(3);
  const conversions = damage.filter(h => h.kind === 'super-break');
  expect(conversions).toHaveLength(3);
  for (const h of conversions) {
    expect(h.result.defense.ignore).toBeCloseTo(0.15);
    expect(h.result.vulnerability.multiplier).toBeCloseTo(1.2);
    expect(h.result.conversionMultiplier).toBe(1.5);
    expect(h.result.eligibleToughnessReduction).toBeCloseTo(h.target === 'enemy1' ? 114.75 : 47.25);
  }
  expect(s.entities[0]?.counters['combustion-delays']).toBe(3);
  expect(s.queue.find(q => q.entity.startsWith('pilot/countdown/'))?.effectiveSpeed).toBe(70);
});

it('倒计时到点解除强化，强化普攻不自带旧版无视弱点', () => {
  const b = scenario(240);
  b.queueUltimate(owner, 'ultimate');
  for (let i = 0; i < 4; i++) { select(b, 'enhancedBasic'); select(b, 'enemy0'); }
  const s = continuePostActions(b);
  expect(s.window?.options.map(o => o.id)).toContain('skill');
  expect(s.entities[1]?.toughness).toBe(60);
  expect(s.queue.some(q => q.entity.startsWith('pilot/countdown/'))).toBe(false);
});

it('完全燃烧前后保留可转化攻击力与攻击期间的效率边界', () => {
  const b = scenario(240);
  b.queueUltimate(owner, 'ultimate');
  const opening = continuePostActions(b);
  expect(opening.av).toBe(0);
  const bonus = Math.floor((build.stats.atk! - 1800) / 10) * 0.007999999;
  expect(b.inspect(owner).find(stat => stat.effective.ref.stat === 'break_dmg')?.effective.value).toBeCloseTo(build.stats.break_dmg! + bonus + 0.25);
  select(b, 'enhancedSkill');
  select(b, 'enemy0');
  const snapshot = continuePostActions(b);
  expect(snapshot.modifiers.filter(m => m.key === 'combustion-skill')).toHaveLength(0);
  expect(snapshot.entities[0]?.energy).toBe(5);
});
