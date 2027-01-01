import { expect, it } from 'vitest';
import scene from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { relicSetId, resolveProperties } from '../../src/battle/profiles/resolve-properties.js';
import { buff } from '../../src/battle/profiles/queries.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleView, EntityDefinition, Step } from '../../src/battle/types.js';

const players = scene.players as PlayerData[];

it.each(players)('$id 的光锥仅在命途相符时装配，任意叠影都保留基础属性', player => {
  for (const rank of [1, 2, 3, 4, 5]) {
    for (const path of ['Memory', 'Rogue']) {
      const lightCone = { ...player.lightCone!, promotion: player.lightCone!.promotion!, rank };
      const result = resolveProperties({ ...player, key: 'probe', form: 0, traces: [], exRankIds: [], relics: [], lightCone }, path);
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      const { properties } = result.value;
      expect(properties.filter(p => p.source === 'lightCone')).toHaveLength(3);
      expect(properties.filter(p => p.source === 'lightConeAbility')).toHaveLength(path === 'Memory' ? 1 : 0);
      expect(composeEquipment({ ...player, ...result.value, path }).map(b => b.id))
        .toEqual(path === 'Memory' ? ['cone/' + lightCone.id] : []);
    }
  }
});

it.each([124, 125, 127, 319, 320, 323])('套装 %i 在件数门槛前后仅应用一次静态词条及动态能力', id => {
  const player = players.find(p => p.relicSets.some(s => s.id === id))!;
  const pieces = player.relics.filter(r => relicSetId(r.tid) === id);
  const required = id < 300 ? 4 : 2;
  expect(pieces).toHaveLength(required);
  for (let count = 1; count <= required; count++) {
    const relics = pieces.slice(0, count).map(r => ({ ...r, subAffixes: r.subAffixes.map(a => ({ ...a, step: a.step ?? 0 })) }));
    const result = resolveProperties({ key: 'probe', avatarId: player.avatarId, form: 0, promotion: 6, level: 80,
      eidolon: 0, traces: [], exRankIds: [], relics }, 'Memory');
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const active = player.properties.filter(p => p.source === 'relicSet' && p.sourceId.startsWith(id + ':') &&
      Number(p.sourceId.split(':')[1]) <= count);
    expect(result.value.properties.filter(p => p.source === 'relicSet')).toEqual(active);
    expect(composeEquipment({ ...player, ...result.value, path: 'Rogue' }).map(b => b.id))
      .toEqual(count === required ? ['set/' + id + '/' + required] : []);
  }
});

const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const check = (verify: (view: BattleView) => void): Step => ({
  kind: 'compute', run(view) { verify(view); return []; },
});

function probe(id: number, speed: number, steps: (spirit: EntityDefinition) => Step[]) {
  const build = players.find(p => p.relicSets.some(s => s.id === id))!;
  const gear = composeEquipment({ ...build, id: 'owner', path: 'Rogue', relicSets: build.relicSets.filter(s => s.id === id) });
  const unit = (name: string, slot: number): EntityDefinition => ({
    id: name, profile: name, name, level: 80, slot, team: name === 'enemy' ? 'enemy' : 'ally',
    stats: { hp: white(4999), spd: white(speed), crit_rate: { mode: 'split', convertible: 0, converted: 0 },
      crit_dmg: { mode: 'split', convertible: 0, converted: 0 } },
  });
  const spirit = { ...unit('spirit', 3), summoner: 'owner' };
  const entities = [unit('owner', 1), unit('ally', 2), unit('enemy', 1)];
  const battle = new BattleRuntime({
    id: 'equipment', version: '1', points: 3, pointLimit: 5, entities,
    profiles: [...entities, spirit].map(({ id }) => ({
      id, behaviors: id === 'owner' ? gear : [], skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    })),
    opening: [...gear.flatMap(g => g.opening ?? []), ...steps(spirit)],
  });
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
}

it.each([[94, 0.32], [95, 0.2], [109, 0.2], [110, 0]])('诗人按开场速度 %i 快照，召唤时不重新读取速度', (speed, rate) => {
  probe(124, speed, spirit => [
    { kind: 'compute', run: v => [buff(v, 'owner', 'haste', 'haste', 'owner', [{ stat: 'spd', amount: 30 }])] },
    { kind: 'spawn', entity: spirit },
    check(v => {
      expect(v.stat('owner', 'crit_rate')).toBeCloseTo(rate);
      expect(v.stat('spirit', 'crit_rate')).toBeCloseTo(rate);
      expect(v.stat('ally', 'crit_rate')).toBe(0);
    }),
  ]);
});

it('拾骨地在主人生命上限达到和跌破 5000 时同步主从暴伤', () => {
  const verify = (amount: number) => check(v => {
    expect(v.stat('owner', 'crit_dmg')).toBeCloseTo(amount);
    expect(v.stat('spirit', 'crit_dmg')).toBeCloseTo(amount);
    expect(v.stat('ally', 'crit_dmg')).toBe(0);
  });
  probe(319, 100, spirit => [
    { kind: 'spawn', entity: spirit }, verify(0),
    { kind: 'compute', run: v => [buff(v, 'owner', 'hp', 'hp', 'owner', [{ stat: 'hp', amount: 1 }])] },
    verify(0.28),
    { kind: 'compute', run: v => [{ kind: 'removeModifier', id: v.modifiers.find(m => m.key === 'hp')!.id, reason: 'test' }] },
    verify(0),
  ]);
});

it('翁法罗斯仅在自有忆灵在场期间给队友加速', () => {
  probe(323, 100, spirit => [
    check(v => expect(v.stat('ally', 'spd')).toBe(100)),
    { kind: 'spawn', entity: spirit },
    check(v => expect(v.stat('ally', 'spd')).toBeCloseTo(108)),
    { kind: 'loseHp', source: 'spirit', target: 'spirit', amount: 4999 },
    check(v => expect(v.stat('ally', 'spd')).toBe(100)),
  ]);
});
