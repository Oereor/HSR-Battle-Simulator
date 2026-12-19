import assert from 'node:assert/strict';

const params = list => list.map(({ Value }) => {
  const value = Number(Value);
  assert(Number.isFinite(value), 'Missing equipment parameter');
  return value;
});

// Deliberately synthetic. Keep the database oracle in tests, out of shipped tables.
function referenceVectors({ runtime, collectPropertyContributions, aggregatePropertyContributions, finalizePlayerStats }) {
  const examples = [
    { avatarId: '1015', level: 72, promotion: 6, traces: [{ pointId: '1015201', rawLevel: 1 }],
      lightCone: { lightConeId: '23046', level: 65, promotion: 5, superimposition: 3 },
      relics: [1, 2, 3, 4].map(type => ({
        tid: String(61080 + type), type, mainAffixId: 1, level: 6,
        subAffixes: [
          { affixId: 5, cnt: 1, step: 1 }, { affixId: 7, cnt: 1, step: 0 },
          { affixId: 8, cnt: 2, step: 3 }, { affixId: 9, cnt: 1, step: 2 },
        ],
      })) },
    { avatarId: '1409', level: 53, promotion: 4, traces: [], relics: [],
      lightCone: { lightConeId: '23042', level: 60, promotion: 5, superimposition: 4 } },
  ];
  const vectors = examples.map(input => {
    const { contributions, diagnostics } = collectPropertyContributions(input, runtime);
    assert.deepEqual(diagnostics, []);
    const buckets = aggregatePropertyContributions(contributions);
    const white = Object.fromEntries(['hp', 'atk', 'def', 'spd'].map(key => [key, buckets[key].base]));
    return { input, contributions, white, stats: finalizePlayerStats(buckets).values };
  });
  return vectors;
}

export async function generateProperties(context) {
  const { table, runtime } = context;
  const { avatarPromotions, lightConePromotions, lightConeAbilities, relicMainAffixes, relicSubAffixes } = runtime;
  const caps = {};
  for (const row of table('EquipmentPromotionConfig')) {
    const phase = row.Promotion ?? 0;
    if (caps[phase] !== undefined) assert.equal(caps[phase], row.MaxLevel);
    caps[phase] = row.MaxLevel;
  }
  const skills = table('EquipmentSkillConfig');
  const cones = {};
  for (const { EquipmentID: id, AvatarBaseType: path, SkillID: skillId, MaxRank } of table('EquipmentConfig')) {
    const ranks = {};
    for (const row of skills.filter(skill => skill.SkillID === skillId)) {
      assert.equal(row.AbilityName, 'Ability' + skillId);
      assert.equal(row.AbilityProperty.length, lightConeAbilities[id][row.Level].length);
      assert(!ranks[row.Level]);
      ranks[row.Level] = { params: params(row.ParamList), properties: lightConeAbilities[id][row.Level] };
    }
    assert.equal(Object.keys(ranks).length, MaxRank);
    assert(lightConePromotions[id]);
    cones[id] = { path, skillId, ranks };
  }
  const relics = {};
  const slots = ['HEAD', 'HAND', 'BODY', 'FOOT', 'NECK', 'OBJECT'];
  for (const row of table('RelicConfig')) {
    const identity = runtime.relics[row.ID];
    assert.equal(identity.slot, slots.indexOf(row.Type) + 1);
    assert.equal(identity.setId, String(row.SetID));
    assert.equal(identity.mainAffixGroup, String(row.MainAffixGroup));
    assert.equal(identity.subAffixGroup, String(row.SubAffixGroup));
    assert.equal(identity.maxLevel, row.MaxLevel);
    relics[row.ID] = { ...identity, mode: row.Mode };
  }
  const sets = {};
  for (const { SetID: id, RequireNum: required, AbilityName: ability, AbilityParamList, PropertyList } of table('RelicSetSkillConfig')) {
    const matches = runtime.relicSets[id].filter(bonus => bonus.required === required);
    assert.equal(matches.length, 1);
    const { properties } = matches[0];
    assert.equal(properties.length, PropertyList.length);
    (sets[id] ??= []).push({ required, ability, params: params(AbilityParamList), properties });
  }
  const traces = Object.fromEntries(Object.entries(runtime.traces)
    .filter(([, point]) => point.pointType === 1).map(([id, point]) => [id, point.properties]));
  return { reference: referenceVectors(context), data: { avatarPromotions, lightConePromotions, caps, cones, relics, relicMainAffixes, relicSubAffixes, sets, traces } };
}
