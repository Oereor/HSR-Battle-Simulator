import { expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { elationWaveOne } from '../../src/battle/profiles/elation-enemies.js';
import { punchline } from '../../src/battle/profiles/elation.js';
import { enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { EnemyData } from '../../src/battle/scene-types.js';
import type { BattleDefinition } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const enemies = scene.waves[0]!.enemies as EnemyData[];
const summons = scene.waves[0]!.summons as EnemyData[];
const split = (white: number) => ({ mode: 'split' as const, ...(white ? { white } : {}), convertible: white, converted: 0 });
function definition(): BattleDefinition {
  return { id: 'celestial', version: '1', opening: [], enemyCapacity: 5, points: 3, pointLimit: 5,
    entities: [{ id: 'test', name: '测试', level: 80, slot: 1, profile: 'test', team: 'ally',
      stats: { hp: split(1e7), atk: split(1000), def: split(1000), spd: split(900), crit_rate: split(0),
        crit_dmg: split(0), effect_res: split(0), break_efficiency: split(0), break_dmg: split(0) } },
    ...enemies.map((e, i) => enemyDefinition(e, i + 1))],
    profiles: [...elationWaveOne(enemies, summons), { id: 'test', skills: [
      { id: 'wait', name: '等待', category: 'basic', plan: () => [] },
      { id: 'split', name: '分裂', category: 'basic', plan: v => [{ kind: 'attack', attack: {
        actor: 'test', label: '分裂', category: 'basic', element: 'physical', trueDamage: true, hits: [{
          targets: v.entities.filter(e => e.hp && e.definition.profile.startsWith('celestial')).map(e => e.definition.id), flat: 1e8 }],
      } }] },
    ] }] };
}

it('天人分裂两代并保留子体最大生命与最大韧性，终代不得再次分裂', () => {
  const b = new BattleRuntime(definition());
  for (let i = 0; i < 3; i++) {
    const w = continuePostActions(b).window!;
    b.submit(w.id, 'split');
    const s = continuePostActions(b);
    expect(s.diagnostic).toBeUndefined();
    const children = s.entities.filter(e => e.hp && e.definition.profile.startsWith('celestial'));
    expect(children).toHaveLength([2, 4, 0][i]!);
    for (const e of children) {
      expect(e.maxHp).toBeCloseTo(summons[i]!.hp);
      expect(e.hp / e.maxHp).toBeCloseTo(i ? 0.66 : 0.85);
      expect(e.toughness).toBeCloseTo((i ? 0.571 : 0.857) * e.definition.toughness!);
    }
    expect(s.fieldResources?.[punchline]).toBe(i ? 15 : 5);
  }
  expect(BattleRuntime.replay(definition(), b.exportReplay()).snapshot()).toEqual(b.snapshot());
});

it('第一波两名敌方可独立轮转，持续伤害按命中判定施加', () => {
  const b = new BattleRuntime(definition());
  let seen = false;
  for (let i = 0; i < 90; i++) {
    const s = continuePostActions(b);
    expect(s.diagnostic).toBeUndefined();
    seen ||= s.modifiers.some(m => m.dot);
    const window = s.window!;
    b.submit(window.id, window.options.find(o => o.id === 'wait')?.id ?? window.options[0]!.id);
  }
  expect(seen).toBe(true);
});
