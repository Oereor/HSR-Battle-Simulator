import type { EnemyData } from '../../src/battle/scene-types.js';
import { expect, it } from 'vitest';
import scene from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { rallyListener } from '../../src/battle/profiles/rally.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, EntityDefinition, Step } from '../../src/battle/types.js';

function battle(opening: Step[]) {
  const seed = (effective: number) => ({ mode: 'total' as const, effective });
  const units = ['hero', 'griffin', 'other'].map((id, index): EntityDefinition => ({
    id, profile: id, name: id, team: index ? 'enemy' : 'ally', slot: index || 1, level: 80,
    stats: { hp: seed(1000), def: { mode: 'split', white: 1000, convertible: 1000, converted: 0 }, spd: seed(100) },
  }));
  const row = (scene.waves[0]!.enemies[1] as EnemyData).skills[403303001]!;
  const b = new BattleRuntime({ id: 'rally', version: 'test', entities: units, points: 3, pointLimit: 5,
    opening, profiles: units.map(({ id }) => ({ id, skills: [{ id: 'wait', name: 'wait', category: 'basic', plan: () => [] }],
      listeners: () => id === 'griffin' ? [rallyListener(id, row, 1)] : [] })) });
  const snapshot = b.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  return { snapshot, hits: b.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace) };
}

const cost: Step = { kind: 'loseHp', target: 'hero', source: 'hero', amount: 100 };
const heal: Step = { kind: 'heal', source: 'hero', target: 'hero', amount: 100 };
const taken: Step = { kind: 'attack', attack: { actor: 'griffin', label: 'attack', category: 'basic', element: 'wind',
  trueDamage: true, hits: [{ targets: ['hero'], flat: 200, crit: false }] } };
const attack: Step = { kind: 'attack', attack: { actor: 'hero', label: 'attack', category: 'basic', element: 'fire',
  hits: [['griffin'], ['griffin', 'other']].map(targets => ({ targets, flat: 100, crit: false })) } };

it('侵蚀只计入施加后的主动消耗，多段命中两人回复剩余侵蚀的四成', () => {
  const { snapshot } = battle([cost, taken, cost, attack]);
  expect(snapshot.entities[0]!.hp).toBeCloseTo(680);
  expect(snapshot.modifiers.find(m => m.name === '侵蚀')?.values?.threshold).toBeCloseTo(0.8);
  expect(battle([taken, taken, attack]).snapshot.entities[0]!.hp).toBeCloseTo(680);
});

it('治疗达到阈值获得焕新，只强化下一次攻击的所有段', () => {
  const { snapshot, hits } = battle([taken, heal, attack, attack]);
  expect(snapshot.entities[0]!.hp).toBe(900);
  expect(snapshot.modifiers.some(m => ['侵蚀', '焕新'].includes(m.name))).toBe(false);
  for (let i = 1; i <= 3; i++) expect(hits[i]!.result.damage).toBeCloseTo(hits[i + 3]!.result.damage * 1.5);
});
