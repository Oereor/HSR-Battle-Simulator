import { expect, it } from 'vitest';
import tables from '../../src/battle/data/player-properties.json' with { type: 'json' };
import scene from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { composeEquipment, coneFactories, setFactories } from '../../src/battle/profiles/equipment.js';
import { resolveProperties } from '../../src/battle/profiles/resolve-properties.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import archerGear from '../../src/battle/profiles/rules/archer-equipment.json' with { type: 'json' };
import acheronGear from '../../src/battle/profiles/rules/acheron-equipment.json' with { type: 'json' };
import breakGear from '../../src/battle/profiles/rules/break-equipment.json' with { type: 'json' };
import supportGear from '../../src/battle/profiles/rules/phase-six-four-equipment.json' with { type: 'json' };
import elationGear from '../../src/battle/profiles/rules/elation-equipment.json' with { type: 'json' };
import seeleGear from '../../src/battle/profiles/rules/seele-equipment.json' with { type: 'json' };
import memoryGear from '../../src/battle/profiles/rules/memory-equipment.json' with { type: 'json' };
import elation from '../../src/battle/profiles/rules/elation.json' with { type: 'json' };
import { compileRules } from '../../src/battle/dsl/rules.js';

const dynamic = [
  '108/4', '110/4', '118/4', '119/4', '121/4', '124/4', '125/4', '127/4', '129/4', '133/4',
  '308/2', '309/2', '314/2', '316/2', '317/2', '319/2', '320/2', '323/2', '325/2', '329/2',
];
const supported = Object.entries(tables.sets).flatMap(([id, tiers]) =>
  tiers.flatMap(tier => !tier.ability || dynamic.includes(id + '/' + tier.required) ? [{ id, tier, tiers }] : []));

it('keeps every registered behavior and every supported static tier in the coverage matrix', () => {
  expect(Object.keys(setFactories).sort()).toEqual(dynamic);
  expect(supported.filter(row => row.tier.ability)).toHaveLength(dynamic.length);
  expect(supported.filter(row => !row.tier.ability)).toHaveLength(30);
  expect(new Set(supported.map(row => row.id)).size).toBe(40);
});

const archer = { ...scene.players[0] as PlayerData };
delete archer.lightCone;

it.each(supported)('binds $id/$tier.required once at its threshold', ({ id, tier, tiers }) => {
  const pieces = archer.relics.filter(piece => Number(id) < 300 ? piece.type <= 4 : piece.type > 4)
    .map(({ type, level, mainAffixId, subAffixes }) => ({
      tid: '6' + id + type, type, level, mainAffixId, subAffixes: subAffixes.map(a => ({ ...a, step: a.step ?? 0 })),
    }));
  for (const count of [tier.required - 1, tier.required]) {
    const result = resolveProperties({ key: 'probe', avatarId: archer.avatarId, form: 0, promotion: 6, level: 80,
      eidolon: 0, traces: [], exRankIds: [], relics: pieces.slice(0, count) }, archer.path);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(result.diagnostics).toEqual([]);
    const active = tiers.filter(t => t.required <= count);
    expect(result.value.properties.filter(p => p.source === 'relicSet')).toEqual(active.flatMap(t =>
      t.properties.map(p => ({ ...p, source: 'relicSet', sourceId: id + ':' + t.required }))));
    const gear = composeEquipment({ ...archer, ...result.value });
    expect(gear.map(b => b.id)).toEqual(active.filter(t => t.ability).map(t => 'set/' + id + '/' + t.required));
  }
});

const packs = [archerGear, acheronGear, breakGear, supportGear, elationGear, seeleGear, memoryGear];
const declarations = packs.map(pack => compileRules(pack, pack === elationGear ? elation : undefined));
it('registers each declaration exactly once and binds its identity to the effective inputs', () => {
  const entries = declarations.flatMap(d => Object.keys(d.profile.entries));
  expect(entries.sort()).toEqual([...Object.keys(coneFactories), ...Object.keys(setFactories)].sort());
  for (const rules of declarations) {
    for (const key of Object.keys(rules.profile.entries)) {
      if (key.includes('/')) {
        const params = supported.find(row => row.id + '/' + row.tier.required === key)!.tier.params;
        expect(setFactories[key]!(archer.id, params).inputKey).toBe(rules.bind(key, archer.id, params));
        continue;
      }
      const id = Number(key);
      const path = tables.cones[key as keyof typeof tables.cones].path;
      const base = { key: 'probe', avatarId: archer.avatarId, form: 0, promotion: 6, level: 80,
        eidolon: 0, traces: [], exRankIds: [], relics: [] };
      for (const rank of [1, 2, 3, 4, 5]) {
        const input = { ...base, lightCone: { id, rank, promotion: 6, level: 80 } };
        const active = resolveProperties(input, path);
        if (!active.ok) throw new Error(JSON.stringify(active.diagnostics));
        const gear = composeEquipment({ ...archer, ...active.value, path });
        expect(gear).toMatchObject([{ id: 'cone/' + key, inputKey: rules.bind(key, archer.id, active.value.lightCone) }]);
        const mismatch = path === 'Rogue' ? 'Warlock' : 'Rogue';
        const inactive = resolveProperties(input, mismatch);
        if (!inactive.ok) throw new Error(JSON.stringify(inactive.diagnostics));
        expect(inactive.value.properties.filter(p => p.source === 'lightCone')).toHaveLength(3);
        expect(inactive.value.properties.filter(p => p.source === 'lightConeAbility')).toEqual([]);
        expect(composeEquipment({ ...archer, ...inactive.value, path: mismatch })).toEqual([]);
      }
    }
  }
});
