import { expect, it } from 'vitest';
import data from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { castoriceProfiles } from '../../src/battle/profiles/allies/castorice.js';
import { cyrenePassive, cyreneProfiles, cyreneTechnique } from '../../src/battle/profiles/allies/cyrene.js';
import { cerydraProfile, train } from '../../src/battle/profiles/allies/cerydra.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { hyacineProfiles } from '../../src/battle/profiles/allies/hyacine.js';
import { remembranceTrailblazerDefinition } from '../../src/battle/profiles/allies/remembrance-trailblazer.js';
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createScenarioDefinition } from '../../src/battle/scene.js';
import type { PlayerData, ServantData } from '../../src/battle/scene-types.js';
import type { BattleDamageTrace, BattleDefinition, DamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { projectSimulationPoints } from '../../src/battle/verification.js';

const player = data.players.find(({ id }) => id === 'cyrene') as PlayerData;
const servant = data.servants.cyrene as ServantData;
const recollection = 'cyrene/recollection';
const story = 'cyrene/story';
const demiurge = `${servant.id}:1`;
const seed = (value: number) => ({ mode: 'split' as const, convertible: value, converted: 0 });
const whiteSeed = (value: number) => ({ ...seed(value), white: value });

function unit(id: string, team: EntityDefinition['team'], slot: number): EntityDefinition {
  return { id, profile: id, name: id, team, slot, level: 80, natural: false,
    stats: { hp: whiteSeed(100_000), def: whiteSeed(1000), spd: whiteSeed(100), crit_rate: seed(0), crit_dmg: seed(0.5) } };
}

function scenario(opening: readonly Step[], actors: readonly EntityDefinition[], speed = whiteSeed(180),
  ownerData = player, servantData = servant): BattleDefinition {
  const owner = unit(player.id, 'ally', 1);
  const enemy = unit('enemy', 'enemy', 1);
  return {
    id: 'cyrene-test', version: 'test', points: 3, pointLimit: 5,
    entities: [{ ...owner, natural: true, stats: { ...owner.stats, spd: speed } }, ...actors, enemy],
    profiles: [...cyreneProfiles(ownerData, servantData), { id: enemy.id, skills: [] }, ...[...new Set(actors
      .map(({ profile }) => profile).filter(profile => profile !== servant.id))]
      .map(id => ({ id, skills: [] }))],
    opening: [...cyrenePassive(ownerData, servantData), ...opening],
  };
}

function ranked(eidolon: number) {
  const result = resolveSkills({ avatarId: 1415, form: 0, key: player.id, level: 80, promotion: 6, eidolon,
    relics: [], exRankIds: [], traces: [1415001, 1415002, 1415003, 1415004, 1415007, 1415301, 1415302]
      .map(id => ({ pointId: String(id), rawLevel: id === 1415007 ? 1 : 2 })),
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return { character: { ...player, ...result.value.player }, spirit: result.value.servant! };
}

function damages(battle: BattleRuntime): DamageTrace[] {
  return battle.history().filter(({ kind }) => kind === 'damage').map(({ detail }) => detail as DamageTrace);
}

function resource(battle: BattleRuntime, entity: string, key: string): number | undefined {
  return battle.inspectEntity(entity).resources.find(({ id }) => id === key)?.value;
}

function nextChoice(battle: BattleRuntime) {
  let state = battle.advance();
  while (state.window?.kind === 'postAction') {
    battle.submit(state.window.id, 'continue');
    state = battle.advance();
  }
  return state;
}

it('tracks Memory’s Curtain Never Falls on each selectable recipient’s own turn', () => {
  const ally = unit('ally', 'ally', 2);
  const fixture = scenario([{ kind: 'skillUse', use: {
    actor: player.id, skill: 'skill', category: 'skill', execute: () => [],
  } }], [ally, { ...unit('unselectable', 'ally', 3), selectable: false }]);
  const battle = new BattleRuntime({ ...fixture, profiles: fixture.profiles.map(profile => profile.id === player.id
    ? { ...profile, behaviors: composeEquipment(player).filter(({ id }) => id === 'cone/24005') } : profile) });
  const first = battle.advance();
  const memory = (snapshot: typeof first) => snapshot.modifiers.filter(({ key }) => key === 'memory');
  expect(memory(first).map(({ holder, lifetime }) => [holder, lifetime?.entity, lifetime?.turns]))
    .toEqual([[player.id, player.id, 3], [ally.id, ally.id, 3]]);
  battle.submit(first.window!.id, 'basic');
  const target = battle.advance().window!;
  battle.submit(target.id, 'enemy');
  const next = nextChoice(battle);
  expect(next.window?.actor).toBe(player.id);
  expect(memory(next).map(({ holder, lifetime }) => [holder, lifetime?.turns])).toEqual([[player.id, 2], [ally.id, 3]]);
});

it('reproduces Evey’s first two attacks, Evey’s damage panel, and the first Netherwing chain', () => {
  const battle = new BattleRuntime(createScenarioDefinition('remembrance-moc'), { mode: 'observed' });
  const first = battle.advance();
  const evey = 'evernight:evey:1';
  expect(first.active).toBe(evey);
  const enhanced = first;
  expect(enhanced.window).toMatchObject({ kind: 'target', actor: evey });
  expect(resource(battle, player.id, recollection)).toBe(7);
  const inspected = battle.inspectEntity(evey);
  expect(inspected.attributes.find(({ effective }) => effective.ref.stat === 'all_dmg')?.effective.value).toBeCloseTo(1.3);
  expect(inspected.effects.filter(effect => effect.visible !== false).flatMap(({ name, values }) =>
    values?.filter(({ label }) => label === 'all_dmg').map(({ value }) => [name, value]) ?? []))
    .toEqual(expect.arrayContaining([['孤独，浮游，漆黑', 0.5], ['众愿啊，汇流如歌', 0.2], ['三相的因果', 0.2],
      ['未眠', 0.3], ['震彻寂壤的怒啸', 0.1]]));
  const normal = damages(battle);
  expect(normal).toHaveLength(12);
  expect(normal.slice(0, 2).map(({ result }) => Math.trunc(result.damage))).toEqual([3796, 911]);
  expect(Math.trunc(normal.reduce((sum, { result }) => sum + result.damage, 0))).toBe(47076);
  battle.submit(enhanced.window!.id, 'unicorn');
  expect(battle.advance().window).toMatchObject({ kind: 'skill', actor: 'netherwing:1' });
  const blast = damages(battle).slice(normal.length);
  expect(blast.filter(({ trueDamage }) => trueDamage).map(({ target, result }) => [target, Math.trunc(result.damage)]))
    .toEqual([['griffin', 16947], ['unicorn', 33895]]);
  expect(Math.trunc(blast.reduce((sum, { result }) => sum + result.damage, 0))).toBe(262686);
  expect(resource(battle, player.id, recollection)).toBe(8);
  expect(resource(battle, 'evernight', 'memoria')).toBe(4);
  expect(battle.inspectEntity('evernight').effects.some(({ name }) => name === '孤独，浮游，漆黑')).toBe(false);
  expect(battle.inspectEntity('evernight').entity.energy).toBe(238);

  battle.submit(battle.snapshot().window!.id, 'skill');
  for (const hp of [25_500, 17_000, 8_500]) {
    const { window } = battle.advance();
    expect(window).toMatchObject({ actor: 'netherwing:1', origin: 'chainTarget' });
    expect(battle.inspectEntity('netherwing:1').entity.hp).toBe(hp);
    expect(resource(battle, 'evernight', 'memoria')).toBe(7);
    expect(battle.ultimateOptions()).toContainEqual(expect.objectContaining({ actor: 'evernight' }));
    battle.submit(window!.id, 'continue');
  }
  for (const target of ['unicorn', 'unicorn', 'griffin', 'griffin', 'griffin', 'griffin']) {
    const { window } = battle.advance();
    expect(window).toMatchObject({ kind: 'decision', label: expect.stringContaining('灼掠幽墟的晦翼') });
    battle.submit(window!.id, target);
  }
  const { window } = battle.advance();
  expect(window).toMatchObject({ kind: 'postAction', actor: 'netherwing:1' });
  battle.queueUltimate('evernight', 'ultimate', window!.id);
  battle.submit(window!.id, 'continue');
  battle.advance();

  const totals = projectSimulationPoints(battle).filter(({ anchor }) => anchor.boundary === 'actionCompleted' &&
    (anchor.actor === 'netherwing:1' || anchor.actor === 'evernight'))
    .map(({ metrics }) => Math.trunc(Number(metrics.find(({ metric }) => metric === 'actionDamage')?.value)));
  expect(totals).toEqual([864983, 196813]);
  const finale = battle.history().find(({ label, context }) => label === 'actionCompleted' &&
    context.actor === 'evernight' && context.skill === 'ultimate');
  const completion = battle.inspectionCheckpoints().find(({ boundary, action }) => boundary === 'action' &&
    action === finale?.context.action);
  expect(battle.checkpoint(completion!.id)?.snapshot.entities.find(({ definition }) =>
    definition.id === 'evernight')?.counters.memoria).toBe(14);
});

it.each(['1415101', '1415102', '1415103'])('gates Cyrene trace %s independently', disabled => {
  const character = { ...player, traces: player.traces.filter(t => t.pointId !== disabled) };
  const ally = { ...unit('ally', 'ally', 2), path: 'Memory' };
  const spirit = { ...unit('spirit', 'ally', 3), summoner: ally.id };
  const use: Step = { kind: 'skillUse', use: {
    actor: spirit.id, skill: 'test', category: 'skill', execute: () => [],
  } };
  const battle = new BattleRuntime(scenario([use, use], [ally, spirit], whiteSeed(180), character));
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(resource(battle, player.id, recollection)).toBe((disabled === '1415102' ? 0 : 2) + (disabled === '1415101' ? 1 : 2));
  expect(state.modifiers.some(m => m.key === 'cyrene/triad-damage')).toBe(disabled !== '1415103');
  expect(state.modifiers.some(m => m.key === 'cyrene/talent-damage')).toBe(true);
});

it('retains Future for servants and counts multiple generations as one contributor', () => {
  const ally = unit('ally', 'ally', 2);
  const first = { ...unit('spirit:1', 'ally', 3), profile: 'spirit', summoner: ally.id };
  const second = { ...first, id: 'spirit:2' };
  const use = (actor: string): Step => ({ kind: 'skillUse', use: {
    actor, skill: 'test', category: 'skill', execute: () => [],
  } });
  const battle = new BattleRuntime(scenario([
    use(ally.id), use(ally.id), use(first.id), use(first.id), { kind: 'depart', entity: first.id, reason: 'test' },
    { kind: 'spawn', entity: second }, use(second.id),
  ], [ally, first]));
  expect(battle.advance().diagnostic).toBeUndefined();
  expect(resource(battle, player.id, recollection)).toBe(4);
  expect(battle.inspectEntity(player.id).entity.counters['cyrene/future-actors']).toBe(2);
  expect(battle.inspectEntity(ally.id).effects.some(({ name }) => name === '未来')).toBe(false);
  expect(battle.inspectEntity(second.id).effects.some(({ name }) => name === '未来')).toBe(true);
});

it.each([true, false])('triggers Future once when Netherwing is defeated or uses its final breath chain (defeated: %s)', defeated => {
  const castorice = data.players.find(({ id }) => id === 'castorice') as PlayerData;
  const netherwing = data.servants.castorice as ServantData;
  const owner = unit(castorice.id, 'ally', 2);
  const dragon = { ...unit('netherwing:1', 'ally', 3), profile: netherwing.id, summoner: owner.id,
    element: 'quantum' as const, natural: !defeated, initialAgRatio: 0 };
  const failure: Step = defeated
    ? { kind: 'loseHp', source: 'enemy', target: dragon.id, amount: 100_000 }
    : { kind: 'counter', entity: dragon.id, key: 'netherwing-lifespan', amount: 1, set: true };
  const fixture = scenario([...cyreneTechnique(player), failure], [owner, dragon]);
  const battle = new BattleRuntime({ ...fixture,
    entities: fixture.entities.map(e => e.id === 'enemy' ? { ...e, stats: { ...e.stats, hp: whiteSeed(10_000_000) } } : e),
    profiles: [...fixture.profiles.filter(p => p.id !== owner.profile && p.id !== dragon.profile),
      ...castoriceProfiles(castorice, netherwing)],
  }, { mode: 'seeded', seed: 1 });
  const opening = battle.advance();
  if (!defeated) {
    expect(opening.window).toMatchObject({ actor: dragon.id, kind: 'skill', options: [{ id: 'skill' }] });
    battle.submit(opening.window!.id, 'skill');
  }
  const state = nextChoice(battle);
  expect(state.diagnostic).toBeUndefined();
  const trace = battle.history();
  const starts = trace.filter(({ label }) => label === 'insertAbilityStarted');
  expect(starts).toHaveLength(defeated ? 1 : 0);
  if (defeated) expect(starts[0]?.detail).toMatchObject({
    actor: dragon.id,
    holderModifiers: [{ key: 'cyrene/future', holder: dragon.id, source: player.id }],
  });
  expect(resource(battle, player.id, recollection)).toBe(1);
  expect(battle.inspectEntity(player.id).entity.counters['cyrene/future-actors']).toBe(1);
  expect(state.modifiers.some(m => m.key === 'cyrene/future' && m.holder === dragon.id)).toBe(false);
  expect(damages(battle).filter(damage => damage.trueDamage)).toContainEqual(expect.objectContaining({
    actor: dragon.id, target: 'enemy',
  }));
});

it('adds Sky Poem stacks across Demiurge uses and spends one after Hyacine heals with a skill', () => {
  const build = data.players[2] as PlayerData;
  const ally = unit(build.id, 'ally', 2);
  const healer = { ...ally, avatarId: build.avatarId, natural: true, stats: { ...ally.stats, spd: whiteSeed(1000) } };
  const spirit = { ...unit(demiurge, 'ally', 7), profile: servant.id, summoner: player.id };
  const use: Step = { kind: 'skillUse', use: {
    actor: spirit.id, skill: 'servant-skill', gameplayType: 'servant', category: 'extra', execute: () => [],
  } };
  const heal: Step = { kind: 'heal', source: healer.id, target: player.id, amount: 100 };
  const imitation = { ...unit('unrelated', 'ally', 5), avatarId: build.avatarId, summoner: healer.id };
  const fixture = scenario([use, use, use], [healer, spirit, imitation]);
  const [profile] = hyacineProfiles(build, data.servants.hyacine as ServantData);
  const battle = new BattleRuntime({ ...fixture, profiles: fixture.profiles.map(entry => entry.id === healer.profile ? {
    ...profile!, skills: [{ id: 'test', name: '治疗测试', category: 'skill', plan: () => [heal] }],
  } : entry) });
  for (const stacks of [6, 5, 4]) {
    const state = nextChoice(battle);
    expect(state.diagnostic).toBeUndefined();
    expect(state.window?.actor).toBe(healer.id);
    expect(state.modifiers.some(m => m.holder === imitation.id && m.key === 'cyrene/sky-poem')).toBe(false);
    expect(state.modifiers.find(m => m.holder === healer.id && m.key === 'cyrene/sky-poem')).toMatchObject({
      source: player.id, values: { extraHealRatio: servant.skills['1141519']!.params[0] },
    });
    expect(battle.inspectEntity(healer.id).effects).toContainEqual(expect.objectContaining({
      name: '献予「天空」之诗', stacks,
    }));
    expect(battle.inspectEntity(healer.id).entity.counters['ica-healing'] ?? 0).toBeCloseTo((6 - stacks) * 172);
    if (stacks > 4) battle.submit(state.window!.id, 'test');
  }
});

it('records the field’s true damage on the hit that depletes an enemy', () => {
  const ally = unit('ally', 'ally', 2);
  const fixture = scenario([
    { kind: 'modifier', modifier: { id: 'field', key: 'cyrene/field', name: '盛放吧，来世的乐土',
      source: player.id, holder: player.id, values: { trueDamage: 0.24 } } },
    { kind: 'attack', attack: { actor: ally.id, category: 'skill', label: '测试伤害', element: 'ice',
      hits: [{ targets: ['enemy'], flat: 200_000, crit: false }, { targets: ['enemy'], flat: 200_000, crit: false }] } },
  ], [ally]);
  const battle = new BattleRuntime(fixture);
  battle.advance();
  const hits = damages(battle);
  expect(hits.map(({ actor }) => actor)).toEqual([ally.id, ally.id]);
  expect(hits[1]).toMatchObject({ hpBefore: 0, hpAfter: 0 });
  expect(hits[1]?.result.damage).toBeCloseTo(hits[0]!.result.damage * 0.24);
  expect(battle.history().filter(({ kind, label }) => kind === 'event' && label === 'entityDied')).toHaveLength(1);
});

it('triggers realm damage only when the hit reduces the enemy HP through its shield', () => {
  const ally = unit('ally', 'ally', 2);
  const battle = new BattleRuntime(scenario([
    { kind: 'modifier', modifier: { id: 'field', key: 'cyrene/field', name: '盛放吧，来世的乐土',
      source: player.id, holder: player.id, values: { trueDamage: 0.24 } } },
    { kind: 'modifier', modifier: { id: 'shield', key: 'shield', name: '护盾', source: 'enemy', holder: 'enemy', hpShield: 700 } },
    { kind: 'attack', attack: { actor: ally.id, category: 'skill', label: '测试伤害', element: 'ice',
      hits: [{ targets: ['enemy'], flat: 1000, crit: false }, { targets: ['enemy'], flat: 1000, crit: false }] } },
  ], [ally]));
  battle.advance();
  const hits = damages(battle);
  expect(hits.map(({ actor }) => actor)).toEqual([ally.id, ally.id, ally.id]);
  expect(hits[0]?.hpAfter).toBe(hits[0]?.hpBefore);
  expect(hits[1]!.hpAfter).toBeLessThan(hits[1]!.hpBefore);
  expect(hits[2]!.result.damage).toBeCloseTo(hits[1]!.result.damage * 0.24);
});

it('triggers realm damage for the direct break and the attack hit that caused it', () => {
  const ally = unit('ally', 'ally', 2);
  const fixture = scenario([
    { kind: 'modifier', modifier: { id: 'field', key: 'cyrene/field', name: '盛放吧，来世的乐土',
      source: player.id, holder: player.id, values: { trueDamage: 0.24 } } },
    { kind: 'attack', attack: { actor: ally.id, category: 'skill', label: '测试量子击破', element: 'quantum',
      hits: [{ targets: ['enemy'], flat: 1000, toughness: 30, crit: false }] } },
  ], [ally]);
  const battle = new BattleRuntime({ ...fixture, entities: fixture.entities.map(definition => definition.id === 'enemy'
    ? { ...definition, toughness: 30, weaknesses: ['quantum'] } : definition) }, { mode: 'seeded', seed: 1 });
  battle.advance();
  const hits = battle.history().filter(({ kind }) => kind === 'damage').map(({ detail }) => detail as BattleDamageTrace);
  expect(hits.map(({ actor, kind }) => [actor, kind])).toEqual([
    [ally.id, 'regular'], [ally.id, 'break'], [ally.id, 'regular'], [ally.id, 'regular'],
  ]);
  expect(hits[2]?.result.damage).toBeCloseTo(hits[0]!.result.damage * 0.24);
  expect(hits[3]?.result.damage).toBeCloseTo(hits[1]!.result.damage * 0.24);
});

it('keeps the damage and realm callbacks for all hits in a segment that defers defeat', () => {
  const ally = { ...unit('healer', 'ally', 2), initialEnergy: 0, energyMax: 140 };
  const sprite = { ...unit('sprite', 'ally', 3), summoner: ally.id, energyOwner: 'summoner' as const };
  const battle = new BattleRuntime(scenario([
    { kind: 'modifier', modifier: { id: 'field', key: 'cyrene/field', name: '结界',
      source: player.id, holder: player.id, values: { trueDamage: 0.24 } } },
    { kind: 'modifier', modifier: { id: 'vulnerability', key: 'vulnerability', name: '易伤',
      source: player.id, holder: 'enemy', damageTaken: { vulnerabilities: 0.5 } } },
    { kind: 'attack', attack: { actor: sprite.id, category: 'skill', label: '测试分段', element: 'ice',
      deferDefeat: true, hits: Array.from({ length: 10 }, () => ({ targets: ['enemy'], flat: 90_000, crit: false })) } },
  ], [ally, sprite]));
  battle.advance();
  const hits = damages(battle);
  expect(hits[1]).toMatchObject({ actor: sprite.id, hpAfter: 0 });
  expect(hits[1]!.hpBefore).toBeGreaterThan(0);
  expect(hits).toHaveLength(20);
  const total = hits[0]!.result.damage;
  for (const [index, hit] of hits.entries()) {
    expect(hit.result.damage).toBeCloseTo(index % 2 === 0 ? total : total * 0.24);
  }
  const trace = battle.history();
  const deaths = trace.filter(({ label }) => label === 'entityDied');
  expect(deaths).toHaveLength(1);
  expect(deaths[0]?.detail).toMatchObject({ actor: sprite.id, target: 'enemy' });
  expect(deaths[0]!.sequence).toBeGreaterThan(trace.findLast(({ kind }) => kind === 'damage')!.sequence);
  const energy = trace.filter(({ label }) => label === 'energyChanged');
  expect(energy.map(({ detail }) => detail)).toEqual([expect.objectContaining({
    actor: sprite.id, target: ally.id, amount: 10, gain: expect.objectContaining({ origin: 'defeat' }),
  })]);
});

it('requires 24 Recollection for the first ultimate, spends 12, and returns up to three stored points', () => {
  const ally = unit('ally', 'ally', 2);
  const spirit = { ...unit('spirit', 'ally', 3), summoner: ally.id };
  const use: Step = { kind: 'skillUse', use: { actor: spirit.id, skill: 'test', category: 'skill', execute: () => [] } };
  const battle = new BattleRuntime(scenario([
    { kind: 'counter', entity: player.id, key: recollection, amount: 24, set: true }, use, use, use, use,
  ], [ally, spirit]));
  const { window } = battle.advance();
  expect(resource(battle, player.id, recollection)).toBe(24);
  expect(resource(battle, player.id, 'cyrene/extra-recollection')).toBe(3);
  battle.queueUltimate(player.id, 'ultimate', window!.id);
  battle.advance();
  expect(resource(battle, player.id, recollection)).toBe(15);
  expect(battle.ultimateOptions()).toContainEqual(expect.objectContaining({ actor: player.id, skill: 'enhancedUltimate' }));
});

it('applies the live 180-SPD team threshold and reserves ice penetration for Cyrene and Demiurge', () => {
  const ally = unit('ally', 'ally', 2);
  const spirit = { ...unit(demiurge, 'ally', 7), profile: servant.id, summoner: player.id };
  const attack = (actor: string, element: 'ice' | 'fire' = 'ice'): Step => ({ kind: 'attack', attack: {
    actor, category: 'skill', label: '测试伤害', element, hits: [{ targets: ['enemy'], flat: 100, crit: false }],
  } });
  const speedChange = (id: string, value: number, layer: 'converted' | 'convertible'): Step => ({
    kind: 'modifier', modifier: {
      id, key: id, name: id, holder: player.id, source: player.id, resolved: [{
        id, source: { instanceId: id, effectId: id }, target: { entity: player.id, stat: 'spd' },
        layer, operation: 'add', value,
      }],
    },
  });
  const battle = new BattleRuntime(scenario([
    attack(ally.id), speedChange('converted-speed', 2, 'converted'), attack(ally.id), attack(player.id),
    speedChange('convertible-speed', 100, 'convertible'), attack(player.id), attack(demiurge), attack(ally.id), attack(player.id, 'fire'),
  ], [ally, spirit], whiteSeed(179.99)));
  expect(battle.advance().diagnostic).toBeUndefined();
  expect(damages(battle).map(({ result }) => result.boost.sum)).toEqual([0.2, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4]);
  expect(damages(battle).map(({ result }) => result.resistance.penetration)).toEqual([0, 0, 0, 1.2, 1.2, 0, 0]);
  expect(battle.inspectEntity(ally.id).attributes.find(({ effective }) => effective.ref.stat === 'all_dmg')?.effective.value)
    .toBeCloseTo(0.4);
});

it('opens the gift for other main-team roles and automatically spends Story at three', () => {
  const ally = unit('ally', 'ally', 2);
  const spirit = { ...unit('spirit', 'ally', 3), summoner: ally.id };
  const fixture = scenario([
    { kind: 'counter', entity: player.id, key: recollection, amount: 24 },
    { kind: 'modifier', modifier: { id: 'owner-hp', key: 'owner-hp', name: '测试生命光环',
      holder: player.id, source: player.id, resolved: [{ id: 'owner-hp', source: { instanceId: 'owner-hp', effectId: 'owner-hp' },
        target: { entity: player.id, stat: 'hp' }, value: 50_000, layer: 'convertible', operation: 'add' }] } },
    { kind: 'loseHp', target: player.id, source: player.id, amount: 15_000 },
  ], [ally, spirit]);
  const battle = new BattleRuntime({
    ...fixture,
    fieldListeners: [{
      kind: 'skillEnded', run: event => event.actor === player.id && event.skill === 'ultimate'
        ? [{ kind: 'counter', entity: player.id, key: recollection, amount: 24 }] : [],
    }],
  });
  let state = battle.advance();
  expect(state.window).toMatchObject({ kind: 'skill', actor: player.id });
  battle.queueUltimate(player.id, 'ultimate', state.window!.id);
  for (const expectedStory of [2, 0]) {
    state = nextChoice(battle);
    expect(state.window).toMatchObject({ kind: 'skill', actor: demiurge });
    const summon = state.entities.find(({ definition }) => definition.id === demiurge)!;
    expect(summon.maxHp).toBeCloseTo(124_000);
    expect(summon.hp).toBeCloseTo(111_600);
    expect(state.window!.options.map(({ id }) => id)).toEqual(['basic', 'skill']);
    battle.submit(state.window!.id, 'skill');
    state = nextChoice(battle);
    expect(state.window).toMatchObject({ kind: 'target', actor: demiurge, options: [{ id: ally.id }] });
    battle.submit(state.window!.id, ally.id);
    state = nextChoice(battle);
    expect(state.window).toMatchObject({ kind: 'skill', actor: player.id });
    expect(resource(battle, demiurge, story)).toBe(expectedStory);
    if (expectedStory !== 0) battle.queueUltimate(player.id, 'enhancedUltimate', state.window!.id);
  }
  expect(battle.history().filter(({ kind, label }) => kind === 'requestStarted' && label === '德谬歌·故事')).toHaveLength(1);
  expect(damages(battle).some(({ actor }) => actor === demiurge)).toBe(true);
  expect(battle.inspectEntity(spirit.id).attributes.find(({ effective }) => effective.ref.stat === 'all_dmg')?.effective.value)
    .toBeCloseTo(0.8);
});

it.each(['demiurge', 'ica', 'ordinary'])('advances only eligible clocks for %s', profile => {
  const spirit = { ...unit(demiurge, 'ally', 7), profile: servant.id, summoner: player.id };
  const status = (key: string, clock: string, firstTurn = 1, turns = 3): Step => ({
    kind: 'modifier', modifier: { id: key, key, name: key, source: key === 'self' ? demiurge : player.id,
      holder: demiurge, lifetime: { entity: clock, turns, firstTurn, boundary: key === 'self' ? 'start' : 'end' } },
  });
  const use = (steps: Step[]): Step => ({ kind: 'skillUse', use: {
    actor: demiurge, skill: 'alternate-id', gameplayType: 'servant', category: 'extra', execute: () => steps,
  } });
  const fixture = scenario([
    status('external', player.id), status('self', demiurge), status('granted', demiurge),
    status('delayed', demiurge, 2), status('expires', demiurge, 1, 2),
    { kind: 'modifier', modifier: { id: 'permanent', key: 'permanent', name: 'permanent', source: player.id, holder: demiurge } },
    use([status('new', demiurge)]), use([status('granted', demiurge)]),
  ], [spirit]);
  const healer = data.players.find(p => p.id === 'hyacine') as PlayerData;
  const ica = hyacineProfiles(healer, data.servants.hyacine as ServantData)[1]!;
  const runtime = new BattleRuntime({ ...fixture, profiles: fixture.profiles.map(p => {
    if (p.id !== servant.id || profile === 'demiurge') return p;
    return profile === 'ica' ? { ...ica, id: p.id } : { id: p.id, skills: [] };
  }) });
  expect(runtime.advance().diagnostic).toBeUndefined();
  const snapshot = runtime.checkpoint('checkpoint:system:opening')!.snapshot;
  const remaining = Object.fromEntries(snapshot.modifiers.map(m => [m.id, m.lifetime?.turns]));
  if (profile === 'ordinary') {
    expect(remaining).toMatchObject({ external: 3, self: 3, delayed: 3, expires: 2 });
    return;
  }
  expect(remaining).toMatchObject({ external: 3, self: 1, granted: 2, delayed: 2, new: 1, permanent: undefined });
  expect(remaining).not.toHaveProperty('expires');
  expect(snapshot.entities.find(e => e.definition.id === demiurge)?.turns).toBe(0);
});

// Simulator characterization for OBS-703. Only the resulting attack is visible in game.
it.each([true, false])('recovers Story once with two new enemies (already queued: %s)', queued => {
  const spirit = { ...unit(demiurge, 'ally', 7), profile: servant.id, summoner: player.id };
  const clear: Step = { kind: 'attack', attack: { actor: player.id, category: 'ultimate', element: 'ice',
    label: '清波', hits: [{ targets: ['enemy', 'old-2'], flat: 1_000_000, crit: false }] } };
  const pending: string[][] = [];
  const probe: Step = { kind: 'compute', run(view) {
    pending.push(view.requests.filter(r => r.actor === demiurge && r.skill === 'story').map(r => r.id));
    return [];
  } };
  // Exercise the real entitySpawned threshold check before or after the wave boundary.
  const full: Step = { kind: 'counter', entity: demiurge, key: story, amount: 3 };
  const spawn: Step = { kind: 'spawn', entity: { ...unit('old-2', 'enemy', 2), profile: 'enemy' } };
  const scene = scenario([
    ...(queued ? [full, spawn, clear] : [spawn, clear, full]), probe,
  ], [spirit]);
  const battle = new BattleRuntime({ ...scene, nextWaves: [{
    entities: [1, 2].map(slot => ({ ...unit('new-' + slot, 'enemy', slot), profile: 'enemy' })),
    opening: [probe],
  }] });
  const state = nextChoice(battle);
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.wave).toBe(2);
  expect(pending.map(ids => ids.length)).toEqual([queued ? 1 : 0, 1]);
  if (queued) expect(pending[1]).toEqual(pending[0]);
  const history = battle.history();
  const starts = history.filter(e => e.kind === 'requestStarted' && e.label === '德谬歌·故事');
  expect(starts.map(e => e.cause)).toEqual(pending[1]);
  expect(damages(battle).filter(hit => hit.actor === demiurge).map(hit => hit.target)).toEqual(['new-1', 'new-2']);
  expect(resource(battle, demiurge, story)).toBe(0);
});

it('recognizes a queued story by skill even when the display label changes', () => {
  const spirit = { ...unit(demiurge, 'ally', 7), profile: servant.id, summoner: player.id };
  const battle = new BattleRuntime(scenario([
    { kind: 'counter', entity: demiurge, key: story, amount: 3 },
    { kind: 'enqueue', request: { actor: demiurge, kind: 'extra', label: '改名', skill: 'story', phase: 'waveEnd' } },
    { kind: 'spawn', entity: { ...unit('second', 'enemy', 2), profile: 'enemy' } },
  ], [spirit]));
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.requests.filter(r => r.actor === demiurge && r.skill === 'story')).toHaveLength(1);
  expect(battle.history().filter(e => e.label === '德谬歌·故事' && e.kind === 'requestStarted')).toHaveLength(0);
});

it.each([0, 1, 2, 3, 4, 5, 6])('Cyrene E%i gates the Story refund and extra bounces, applies E4 before its cap, and adds E6 defense', eidolon => {
  const { character, spirit } = ranked(eidolon);
  const plot = cyreneProfiles(character, spirit)[1]!;
  const playDance = plot.skills.find(row => row.id === 'basic')!;
  const spiritEntity = { ...unit(demiurge, 'ally', 7), profile: spirit.id, summoner: player.id, stats: {
    ...unit(demiurge, 'ally', 7).stats, hp: whiteSeed(1000),
  } };
  const castStory: Step[] = [
    { kind: 'counter', entity: demiurge, key: story, amount: 3 },
    { kind: 'enqueue', request: { actor: demiurge, kind: 'extra', skill: 'story', label: '测试故事' } },
  ];
  const battle = new BattleRuntime(scenario([
    { kind: 'counter', entity: player.id, key: 'cyrene/future-actors', amount: 1 },
    { kind: 'counter', entity: player.id, key: 'cyrene/dance-count', amount: 23 },
    { kind: 'compute', run: view => playDance.plan(view, demiurge) }, ...castStory,
  ], [spiritEntity], whiteSeed(180), character, spirit));
  const final = nextChoice(battle);
  expect(final.status, final.diagnostic).toBe('waiting');
  const hits = damages(battle).filter(hit => hit.actor === demiurge);
  expect(hits).toHaveLength(eidolon >= 1 ? 16 : 4);
  expect(resource(battle, player.id, recollection)).toBe((eidolon >= 1 ? 6 : 0) + (eidolon >= 2 ? 12 : 0));
  expect(hits[0]!.result.base.damage).toBeCloseTo(spirit.skills['1141501']!.params[0]! * 1000);
  const bounce = spirit.skills['1141526']!.params[0]!;
  expect(hits[1]!.result.base.damage).toBeCloseTo((bounce + (eidolon >= 4 ? 23 * 0.06 : 0)) * 1000);
  expect(hits[3]!.result.base.damage).toBeCloseTo((bounce + (eidolon >= 4 ? 24 * 0.06 : 0)) * 1000);
  expect(hits[0]!.result.defense.reduction).toBe(0);
  expect(hits[2]!.result.defense.reduction).toBe(eidolon >= 6 ? 0.2 : 0);
  expect(final.entities.find(row => row.definition.id === player.id)?.counters['cyrene/dance-count'])
    .toBe(eidolon >= 4 ? 24 : 23);
});

it.each([2, 5])('Cyrene E%i counts the summoner and distinct recipients once and caps the field multiplier', eidolon => {
  const { character, spirit } = ranked(eidolon);
  const castPoem = cyreneProfiles(character, spirit)[1]!.skills.find(row => row.id === 'skill')!;
  const allies = ['one', 'two', 'three', 'four'].map((id, i) => unit(id, 'ally', i + 2));
  const spiritEntity = { ...unit(demiurge, 'ally', 7), profile: spirit.id, summoner: player.id };
  const scenarioData = scenario([cyreneTechnique(character)[0]!,
    ...['one', 'one', 'two', 'three', 'four'].map(target => ({ kind: 'compute' as const,
      run: (view: Parameters<typeof castPoem.plan>[0]) => castPoem.plan(view, demiurge, target) })),
    { kind: 'attack', attack: { actor: player.id, element: 'ice', category: 'skill', label: '测试真伤',
      hits: [{ targets: ['enemy'], flat: 100, crit: false }] } },
  ], [spiritEntity, ...allies], whiteSeed(180), character, spirit);
  const battle = new BattleRuntime(scenarioData);
  const state = nextChoice(battle);
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.entities.find(row => row.definition.id === player.id)?.counters['cyrene/gift-recipients']).toBe(5);
  expect(state.modifiers.find(row => row.key === 'cyrene/field')?.values?.trueDamage)
    .toBeCloseTo(character.skills.skill!.params[0]! + 0.24);
  const hits = damages(battle);
  expect(hits[1]?.result.damage).toBeCloseTo(hits[0]!.result.damage * (character.skills.skill!.params[0]! + 0.24));
});

it.each([0, 3, 5, 6])('Cyrene E%i applies level gains to both ultimates and each affected servant and poem row', eidolon => {
  const { character, spirit } = ranked(eidolon);
  const levels = Object.fromEntries([...Object.values(character.skills), ...Object.values(spirit.skills)]
    .map(row => [row.id, row.level]));
  for (const id of [141503, 141504, 141514]) expect(levels[id], String(id)).toBe(eidolon >= 3 ? 4 : 2);
  for (const id of [1141501, 1141502, ...Array.from({ length: 14 }, (_, i) => 1141513 + i)]) {
    expect(levels[id], String(id)).toBe(eidolon >= 3 ? 3 : 2);
  }
  for (const id of [141501, 141508, 1141503, 1141505]) expect(levels[id], String(id)).toBe(eidolon >= 5 ? 3 : 2);
  expect(levels[141502]).toBe(eidolon >= 5 ? 4 : 2);
});

it('Cerydra’s dedicated poem follows the Merit holder and returns its charge only when Peerage is spent', () => {
  const { character, spirit } = ranked(3);
  const build = resolveSkills({ avatarId: 1412, form: 0, key: 'cerydra', level: 80, promotion: 6, eidolon: 0,
    relics: [], exRankIds: [], traces: [1, 2, 3, 4, 7].map(index => ({ pointId: `141200${index}`, rawLevel: 1 })),
  });
  if (!build.ok) throw new Error(JSON.stringify(build.diagnostics));
  const cerydra = { ...player, ...build.value.player };
  const spiritEntity = { ...unit(demiurge, 'ally', 7), profile: spirit.id, summoner: player.id };
  const leader = { ...unit('cerydra', 'ally', 2), avatarId: 1412, energyMax: 130, stats: {
    ...unit('cerydra', 'ally', 2).stats, atk: whiteSeed(1000),
  } };
  const option = cyreneProfiles(character, spirit)[1]!.skills.find(row => row.id === 'skill')!;
  const scene = scenario([
    { kind: 'compute', run: view => train(view, cerydra, 'first') },
    { kind: 'compute', run: view => option.plan(view, demiurge, leader.id) },
    { kind: 'compute', run: view => train(view, cerydra, 'second') },
    { kind: 'counter', entity: leader.id, key: 'military-charge', set: true, amount: 5 },
    { kind: 'compute', run: view => train(view, cerydra, 'second') },
    { kind: 'skillUse', use: { actor: 'second', skill: 'skill', category: 'skill', target: 'enemy', copyable: true,
      execute: () => [] } },
  ], [spiritEntity, leader, { ...unit('first', 'ally', 3), stats: { ...leader.stats } },
    { ...unit('second', 'ally', 4), stats: { ...leader.stats } }], whiteSeed(180), character, spirit);
  const battle = new BattleRuntime({ ...scene, profiles: scene.profiles.map(profile => profile.id === leader.id
    ? cerydraProfile(cerydra) : profile) });
  const state = nextChoice(battle);
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.modifiers.filter(row => row.key === 'cyrene/cerydra-poem/recipient').map(row => row.holder)).toEqual(['second']);
  const crit = battle.inspectEntity('second').attributes.find(row => row.effective.ref.stat === 'crit_dmg')!.effective.value;
  expect(crit).toBeCloseTo(0.5 + spirit.skills['1141523']!.params[0]!);
  expect(state.entities.find(row => row.definition.id === leader.id)?.counters['military-charge']).toBe(1);
});

it.each([8007, 8008])('Remembrance Trailblazer %i and each Mimi generation use the dedicated gift and trigger the retained dance', avatarId => {
  const { character, spirit } = ranked(6);
  const build = resolveSkills({ avatarId, form: 0, key: 'trailblazer', level: 80, promotion: 6, eidolon: 0,
    relics: [], exRankIds: [], traces: [1, 2, 3, 4, 7, 301, 302].map(index => ({
      pointId: String(avatarId * 1000 + index), rawLevel: 1,
    })),
  });
  if (!build.ok) throw new Error(JSON.stringify(build.diagnostics));
  const trailblazer = { ...player, ...build.value.player };
  const mimi = build.value.servant!;
  const [ownerProfile, mimiProfile] = remembranceTrailblazerDefinition(avatarId).profiles(trailblazer, mimi);
  const enhanced = ownerProfile!.skills.find(row => row.id === 'enhancedBasic')!;
  const hero = { ...unit(trailblazer.id, 'ally', 2), avatarId, energyMax: 160, stats: {
    ...unit(trailblazer.id, 'ally', 2).stats, atk: whiteSeed(1000),
  } };
  const first = { ...unit('mimi:1', 'ally', 5), profile: mimi.id, summoner: hero.id, stats: hero.stats };
  const second = { ...first, id: 'mimi:2' };
  const spiritEntity = { ...unit(demiurge, 'ally', 7), profile: spirit.id, summoner: player.id };
  const giftSkill = cyreneProfiles(character, spirit)[1]!.skills.find(row => row.id === 'skill')!;
  const scene = scenario([
    { kind: 'spawn', entity: first },
    { kind: 'compute', run: view => giftSkill.plan(view, demiurge, hero.id) },
    { kind: 'depart', entity: first.id, reason: 'test' }, { kind: 'spawn', entity: second },
    { kind: 'counter', entity: hero.id, key: 'mimi-epic', amount: 1 },
    { kind: 'skillUse', use: { actor: hero.id, skill: 'enhancedBasic', category: 'basic',
      execute: view => enhanced.plan(view, hero.id) } },
  ], [spiritEntity, hero], whiteSeed(180), character, spirit);
  const battle = new BattleRuntime({ ...scene,
    profiles: [...scene.profiles.map(p => p.id === hero.id ? ownerProfile! : p), mimiProfile!],
    entities: scene.entities.map(entity => entity.id === 'enemy' ? { ...entity, stats: { ...entity.stats, hp: whiteSeed(50) } }
      : entity.id === character.id ? { ...entity, stats: { ...entity.stats, crit_rate: { mode: 'split', convertible: 0.2, converted: 0.3 } } }
        : entity),
    nextWaves: [{ entities: [{ ...unit('wave-two-foe', 'enemy', 1), profile: 'enemy', stats: {
      ...unit('enemy', 'enemy', 1).stats, hp: whiteSeed(1e7),
    } }] }],
  });
  const state = nextChoice(battle);
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.wave).toBe(2);
  const expected = spirit.skills['1141513']!.params;
  expect(state.modifiers.filter(row => row.key === 'cyrene/trailblazer-poem').map(row => row.holder)).toEqual([hero.id, second.id]);
  for (const id of [hero.id, second.id]) {
    const attributes = battle.inspectEntity(id).attributes;
    expect(attributes.find(row => row.effective.ref.stat === 'atk')!.effective.value).toBeCloseTo(1000 + 100_000 * expected[0]!);
    expect(attributes.find(row => row.effective.ref.stat === 'crit_rate')!.effective.value).toBeCloseTo(0.2 * expected[1]!);
  }
  expect(damages(battle).filter(hit => hit.actor === demiurge).map(hit => hit.target)).toEqual(['wave-two-foe', 'wave-two-foe']);
  expect(battle.history().filter(row => row.label === '德谬歌·献予「创世」之诗' && row.kind === 'requestStarted')).toHaveLength(1);
  expect(resource(battle, demiurge, story)).toBe(0);
  expect(resource(battle, player.id, recollection)).toBe(13);
});

it('Cyrene E6 advances teammates during the first Ultimate without prematurely starting the Story halo', () => {
  const { character, spirit } = ranked(6);
  const ally = { ...unit('ally', 'ally', 2), natural: true };
  const battle = new BattleRuntime(scenario([
    { kind: 'counter', entity: player.id, key: recollection, amount: 12 },
  ], [ally], whiteSeed(180), character, spirit));
  const before = nextChoice(battle);
  expect(before.window?.actor).toBe(player.id);
  battle.queueUltimate(player.id, 'ultimate', before.window!.id);
  const after = nextChoice(battle);
  expect(after.window?.actor).toBe(demiurge);
  expect(after.modifiers.some(row => row.key === 'cyrene/story-defense/recipient')).toBe(false);
  const advances = battle.history().filter(row => row.label === 'timelineAdjusted').map(row => row.detail as Fact);
  expect(advances.filter(row => row.target === ally.id)).toEqual([expect.objectContaining({ amount: expect.any(Number) })]);
  expect(advances.find(row => row.target === ally.id)!.amount).toBeLessThan(-2000);
});

it('Cyrene E6 reapplies the Story halo to new enemies and advances once on the second Story', () => {
  const { character, spirit } = ranked(6);
  const skill = cyreneProfiles(character, spirit)[1]!.skills.find(row => row.id === 'story')!;
  const spiritEntity = { ...unit(demiurge, 'ally', 7), profile: spirit.id, summoner: player.id, stats: {
    ...unit(demiurge, 'ally', 7).stats, hp: whiteSeed(1000),
  } };
  const hit: Step = { kind: 'attack', attack: { actor: player.id, category: 'basic', element: 'ice', label: '测试光环',
    hits: [{ targets: ['new'], flat: 100, crit: false }],
  } };
  const secondEnemy = { ...unit('new', 'enemy', 2), profile: 'enemy' };
  const battle = new BattleRuntime(scenario([
    { kind: 'compute', run: view => skill.plan(view, demiurge) },
    { kind: 'compute', run: view => skill.plan(view, demiurge) },
    { kind: 'spawn', entity: secondEnemy }, hit, { kind: 'depart', entity: demiurge, reason: 'test' }, hit,
  ], [spiritEntity], whiteSeed(180), character, spirit));
  const after = nextChoice(battle);
  expect(after.status, after.diagnostic).toBe('waiting');
  const advances = battle.history().filter(row => row.label === 'timelineAdjusted').map(row => row.detail as Fact);
  expect(advances.filter(row => row.target === player.id).map(row => row.amount)).toEqual([-2400]);
  expect(damages(battle).filter(hit => hit.target === secondEnemy.id).map(hit => hit.result.defense.reduction)).toEqual([0.2, 0]);
});
