import { expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';
import data from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { evernightPassive, evernightProfiles, evernightTechnique } from '../../src/battle/profiles/allies/evernight.js';
import type { PlayerData, ServantData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, Step } from '../../src/battle/types.js';

const build = data.players.find(({ id }) => id === 'evernight') as PlayerData;
const servant = data.servants.evernight as ServantData;
const evey = 'evernight:evey:1';

function scenario(player: PlayerData = build, afterOpening: readonly Step[] = []): BattleDefinition {
  return {
    id: 'evernight-unit', version: 'test', points: 3, pointLimit: 5,
    entities: [{ id: player.id, profile: player.id, name: player.name, level: player.level, slot: 1,
      team: 'ally', path: 'Memory', energyMax: player.energyMax!, stats: createStatSeedFromPropertyContributions(player.id, player.properties).stats },
    { id: 'enemy', profile: 'enemy', name: '敌方测试单位', level: 80, slot: 1, team: 'enemy', natural: false,
      stats: { hp: { mode: 'total', effective: 1_000_000 },
        def: { mode: 'split', white: 1000, convertible: 1000, converted: 0 }, spd: { mode: 'total', effective: 100 } } }],
    profiles: [...evernightProfiles(player, servant), { id: 'enemy', skills: [] }],
    opening: [...evernightPassive(player, servant), ...evernightTechnique(player), ...afterOpening],
  };
}

it('summons an independent fast servant and applies E1 to its six actual hits', () => {
  const runtime = new BattleRuntime(scenario());
  while (runtime.history().filter(({ label, kind }) => kind === 'damage' && label === '追忆，蹁跹，如雨').length < 6) {
    const snapshot = runtime.step();
    if (snapshot.status !== 'running') throw new Error(snapshot.diagnostic ?? snapshot.window?.label ?? snapshot.status);
  }
  const state = runtime.checkpoint('checkpoint:system:opening')!;
  expect(runtime.inspectEntity('evernight', state.id).resources).toContainEqual({
    id: 'memoria', name: '忆质', holder: 'evernight', value: 6,
  });
  const unit = state.snapshot.entities.find(({ definition }) => definition.id === evey)!;
  expect(unit.definition.summoner).toBe('evernight');
  expect(unit.maxHp).toBeCloseTo(build.stats.hp! * 0.5, 8);
  expect(runtime.inspectEntity(evey, state.id).attributes.find(({ effective }) => effective.ref.stat === 'spd')?.effective.value).toBe(160);
  const strikes = runtime.history().filter(({ label, kind }) => kind === 'damage' && label === '追忆，蹁跹，如雨')
    .map(({ detail }) => detail as DamageTrace);
  expect(strikes.map(({ hit, result }) => [hit, result.original.multiplier])).toEqual(
    Array.from({ length: 6 }, (_, index) => [index + 1, 1.5]));
});

it('counts HP loss once for each attacked target and excludes maximum-HP remapping', () => {
  const runtime = new BattleRuntime(scenario(build, [{ kind: 'attack', attack: {
    actor: 'enemy', category: 'skill', label: '测试多段攻击', element: 'ice', hits: [
      { targets: ['evernight', evey], flat: 100, crit: false }, { targets: ['evernight', evey], flat: 100, crit: false },
    ],
  } }, { kind: 'modifier', modifier: { id: 'new-cap', name: '生命上限测试', key: 'new-cap', source: 'enemy', holder: 'evernight',
    resolved: [{ id: 'test-hp', source: { instanceId: 'new-cap', effectId: 'new-cap' },
      target: { entity: 'evernight', stat: 'hp' }, operation: 'whiteRatio', value: -0.05, layer: 'convertible' }] } }]));
  const snapshot = runtime.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  const opening = runtime.checkpoint('checkpoint:system:opening')!;
  expect(runtime.inspectEntity('evernight', opening.id).resources.find(({ id }) => id === 'memoria')?.value).toBe(14);
});

it('consumes the enhanced skill balance before crediting Evey’s lethal sacrifice', () => {
  const runtime = new BattleRuntime(scenario());
  let snapshot = runtime.advance();
  for (let input = 0; input < 8 && snapshot.window?.actor === evey; input++) {
    runtime.submit(snapshot.window.id, snapshot.window.options[0]!.id);
    snapshot = runtime.advance();
  }
  expect(snapshot.diagnostic).toBeUndefined();
  expect(snapshot.entities.find(({ definition }) => definition.id === evey)?.hp).toBe(0);
  expect(runtime.inspectEntity('evernight').resources.find(({ id }) => id === 'memoria')?.value).toBe(4);
});
