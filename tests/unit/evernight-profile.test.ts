import { expect, it } from 'vitest';
import { createScenarioDefinition } from '../../src/battle/scene.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';
import data from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { evernightPassive, evernightProfiles, evernightTechnique } from '../../src/battle/profiles/allies/evernight.js';
import { hyacineProfiles } from '../../src/battle/profiles/allies/hyacine.js';
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import type { PlayerData, ServantData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, Fact, Modifier, Step } from '../../src/battle/types.js';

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

it.each(['1413101', '1413102', '1413103'])('disables only Evernight trace %s at level zero', point => {
  const player = { ...build, traces: build.traces.map(row => row.pointId === point ? { ...row, rawLevel: 0 } : row) };
  const runtime = new BattleRuntime(scenario(player));
  expect(runtime.advance().diagnostic).toBeUndefined();
  const opening = runtime.checkpoint('checkpoint:system:opening')!.snapshot;
  const crit = opening.modifiers.filter(entry => entry.key === 'evernight-trace-crit');
  expect(crit.map(entry => entry.holder).sort()).toEqual(point === '1413101' ? [] : [build.id, evey]);
  expect(opening.entities.find(unit => unit.definition.id === build.id)?.counters.memoria)
    .toBe(point === '1413102' ? 3 : 6);
  expect(opening.modifiers.find(entry => entry.key === 'evernight-crit-aura')?.values?.bonus)
    .toBe(point === '1413103' ? 0 : 0.05);
});

it.each([true, false])('uses the shared Skill02 conversion with Evey present = %s', present => {
  const action = evernightProfiles(build, servant)[0]!.skills.find(skill => skill.id === 'skill')!;
  const runtime = new BattleRuntime(scenario(build, [
    present ? { kind: 'adjustHp', source: build.id, target: evey, amount: -100 }
      : { kind: 'depart', entity: evey, reason: 'test replacement' },
    { kind: 'skillUse', use: { actor: build.id, skill: action.id, category: action.category,
      execute: view => action.plan(view, build.id) } },
  ]));
  expect(runtime.advance().diagnostic).toBeUndefined();
  const opening = runtime.checkpoint('checkpoint:system:opening')!.snapshot;
  const active = opening.entities.filter(unit => unit.definition.summoner === build.id && !unit.departed);
  expect(active.map(unit => unit.definition.id)).toEqual([present ? evey : 'evernight:evey:2']);
  expect(active[0]!.hp).toBe(active[0]!.maxHp);
  expect(opening.modifiers.find(entry => entry.key === 'evernight-crit-aura')?.values?.ratio)
    .toBe(build.skills.skill!.params[0]);
});

function enemyFormation(steps: readonly Step[] = [], hidden?: string): BattleDefinition {
  const fixture = scenario(build, steps);
  const [player, enemy] = fixture.entities;
  return { ...fixture, entities: [player!, ...['right', 'left', 'middle'].map((id, index) => ({
    ...enemy!, id, slot: [3, 1, 2][index]!, selectable: id !== hidden,
  }))] };
}

function eveyFirstTarget(definition: BattleDefinition): string | undefined {
  const runtime = new BattleRuntime(definition);
  expect(runtime.advance().diagnostic).toBeUndefined();
  const hit = runtime.history().find(({ label, kind }) => kind === 'damage' && label === '追忆，蹁跹，如雨');
  return (hit?.detail as DamageTrace | undefined)?.target;
}

it('uses the most neighboring targets and keeps ordinary automatic targeting out of observation windows', () => {
  const fixture = enemyFormation();
  expect(eveyFirstTarget(fixture)).toBe('middle');
  const observed = new BattleRuntime(fixture, { mode: 'observed' });
  const snapshot = observed.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  expect(snapshot.window?.origin === 'observation' &&
    snapshot.window.options.some(({ id }) => ['left', 'middle', 'right'].includes(id))).toBe(false);
});

it('uses the legal target of Evernight’s previous basic attack before scoring unmarked enemies', () => {
  expect(eveyFirstTarget(enemyFormation([{ kind: 'skillUse', use: {
    actor: build.id, target: 'left', skill: 'basic', category: 'basic', execute: () => [],
  } }]))).toBe('left');
});

it('re-scores legal enemies when the marked enemy is defeated or cannot be selected', () => {
  const mark = (target: string): Step => ({ kind: 'modifier', modifier: {
    id: 'test-mark', key: 'evernight-previous-target', source: build.id, holder: target, name: '长夜月·上次目标',
  } });
  expect(eveyFirstTarget(enemyFormation([mark('middle')], 'middle'))).toBe('right');
  expect(eveyFirstTarget(enemyFormation([mark('left'), {
    kind: 'loseHp', target: 'left', source: 'left', amount: 1_000_000,
  }]))).toBe('right');
});

it.each([{ priority: 'higher', holder: 'left', target: 'left' }, { priority: 'lower', holder: 'middle', target: 'right' }] as const)(
  'applies a $priority targeting modifier before resolving the highest normal score', ({ priority, holder, target }) => {
    const modifier: Modifier = { id: 'test-target-priority', key: 'test-target-priority', name: 'AI 目标优先级',
      holder, source: holder, autoTargetPriority: priority };
    expect(eveyFirstTarget(enemyFormation([{ kind: 'modifier', modifier }]))).toBe(target);
  });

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

it('refreshes the E1 enemy count between targets of the same group hit', () => {
  const fixture = scenario(build, [{ kind: 'attack', attack: {
    actor: evey, label: '群攻击杀顺序', category: 'extra', element: 'ice',
    hits: [{ targets: ['first', 'second', 'enemy'], flat: 1_000, crit: false }],
  } }]);
  const target = fixture.entities.find(({ id }) => id === 'enemy')!;
  const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities,
    ...['first', 'second'].map((id, index) => ({ ...target, id, slot: index + 2,
      stats: { ...target.stats, hp: { mode: 'total' as const, effective: 1 } } })),
  ] });
  expect(battle.advance().diagnostic).toBeUndefined();
  const hits = battle.history().filter(({ label, kind }) => label === '群攻击杀顺序' && kind === 'damage')
    .map(({ detail }) => detail as DamageTrace);
  expect(hits.map(({ target: id, hpAfter, result }) => [id, hpAfter === 0, result.original.multiplier]))
    .toEqual([['first', true, 1.25], ['second', true, 1.3], ['enemy', false, 1.5]]);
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

it('credits Hyacine E1 after Evey’s hit and consumes Memoria before the lethal sacrifice', () => {
  const hyacine = data.players.find(({ id }) => id === 'hyacine') as PlayerData;
  const fixture = scenario(build, [{ kind: 'modifier', modifier: {
    id: 'test-rain', key: 'after-rain', name: '雨过天晴', source: hyacine.id, holder: hyacine.id,
  } }]);
  const runtime = new BattleRuntime({ ...fixture, entities: [...fixture.entities, {
    id: hyacine.id, profile: hyacine.id, name: hyacine.name, level: hyacine.level, slot: 2,
    team: 'ally', natural: false, stats: createStatSeedFromPropertyContributions(hyacine.id, hyacine.properties).stats,
  }], profiles: [...fixture.profiles, ...hyacineProfiles(hyacine, data.servants.hyacine as ServantData)] });
  let snapshot = runtime.advance();
  for (let input = 0; input < 8 && snapshot.window?.actor === evey; input++) {
    runtime.submit(snapshot.window.id, snapshot.window.options[0]!.id);
    snapshot = runtime.advance();
  }
  expect(snapshot.diagnostic).toBeUndefined();
  expect(snapshot.entities.find(({ definition }) => definition.id === evey)?.hp).toBe(0);
  expect(runtime.inspectEntity('evernight').resources.find(({ id }) => id === 'memoria')?.value).toBe(4);
  const events = runtime.history().filter(({ kind, context }) => kind === 'event' && context.skill === 'servant-skill');
  const heal = events.find(({ label, detail }) => label === 'healed' &&
    (detail as Fact).actor === hyacine.id && (detail as Fact).target === evey)!;
  const sacrifice = events.find(({ label, detail }) => label === 'hpChanged' &&
    (detail as Fact).target === evey && (detail as Fact).hp?.after === 0)!;
  expect((heal.detail as Fact).amount).toBeGreaterThan(0);
  expect(heal.sequence).toBeGreaterThan(events.findLast(({ label }) => label === 'attackEnded')!.sequence);
  expect(heal.sequence).toBeLessThan(sacrifice.sequence);
});

it('replaces Evey’s preferred target before a lethal Evernight basic attack', () => {
  const basic = evernightProfiles(build, servant)[0]!.skills.find(({ id }) => id === 'basic')!;
  const use = (target: string): Step => ({ kind: 'skillUse', use: {
    actor: build.id, target, skill: basic.id, category: basic.category,
    execute: view => basic.plan(view, build.id, target),
  } });
  const fixture = scenario(build, [use('enemy'), use('fragile')]);
  const enemy = fixture.entities[1]!;
  const runtime = new BattleRuntime({ ...fixture, entities: [...fixture.entities,
    { ...enemy, id: 'fragile', slot: 2, stats: { ...enemy.stats, hp: { mode: 'total', effective: 1 } } },
  ] });
  expect(runtime.advance().diagnostic).toBeUndefined();
  const opening = runtime.checkpoint('checkpoint:system:opening')!;
  expect(opening.snapshot.entities.find(({ definition }) => definition.id === 'fragile')?.hp).toBe(0);
  expect(opening.snapshot.modifiers.some(({ key }) => key === 'evernight-previous-target')).toBe(false);
  const trace = runtime.history();
  const mark = trace.find(({ kind, label, detail }) => kind === 'event' && label === 'modifierAdded' &&
    (detail as Fact).target === 'fragile');
  const damage = trace.find(({ kind, detail }) => kind === 'damage' && (detail as DamageTrace).target === 'fragile');
  expect(mark?.sequence).toBeLessThan(damage!.sequence);
});

it('credits Evernight’s ultimate energy before Evey deals the ultimate damage', () => {
  const runtime = new BattleRuntime(scenario(build, [
    { kind: 'energy', entity: build.id, amount: build.energyMax! },
    { kind: 'enqueue', request: { kind: 'ultimate', actor: build.id, skill: 'ultimate', label: '长夜月终结技' } },
  ]));
  expect(runtime.advance().diagnostic).toBeUndefined();
  const trace = runtime.history();
  const refund = trace.find(({ kind, label, detail, context }) => kind === 'event' && label === 'energyChanged' &&
    context.skill === 'ultimate' && (detail as Fact).target === build.id && (detail as Fact).gain?.amount === 5);
  const damage = trace.find(({ kind, detail, context }) => kind === 'damage' && context.skill === 'ultimate' &&
    (detail as DamageTrace).actor === evey);
  expect(refund?.sequence).toBeLessThan(damage!.sequence);
});

it('retains the Deliverer halo for replacement servants and excludes battle events', () => {
  const nextEvey = 'evernight:evey:2';
  const fixture = scenario(build, [
    { kind: 'skillUse', use: { actor: build.id, skill: 'skill', category: 'skill', execute: () => [] } },
    { kind: 'depart', entity: evey, reason: '测试忆灵离场' },
    { kind: 'compute', run: view => [{ kind: 'spawn', entity: {
      ...view.entities.find(({ definition }) => definition.id === evey)!.definition, id: nextEvey,
    } }] },
  ]);
  const equipment = composeEquipment(build).filter(({ id }) => id === 'set/127/4');
  const battleEvent = { ...fixture.entities[1]!, id: 'battle-event', team: 'ally' as const, slot: 3,
    battleEvent: true, selectable: false, occupiesFormation: false };
  const runtime = new BattleRuntime({ ...fixture, entities: [...fixture.entities, battleEvent], profiles: fixture.profiles.map(profile =>
    profile.id === build.id ? { ...profile, behaviors: equipment } : profile) });
  expect(runtime.advance().diagnostic).toBeUndefined();
  const opening = runtime.checkpoint('checkpoint:system:opening')!;
  const hp = runtime.inspectEntity(nextEvey, opening.id).attributes.find(({ effective }) => effective.ref.stat === 'hp')!.effective;
  const boost = hp.contributions.filter(({ source }) => source.effectId === 'deliverer-hp');
  expect(boost).toHaveLength(1);
  expect(boost[0]!.amount).toBeCloseTo(hp.seed!.white! * 0.24);
  expect(opening.snapshot.modifiers).toContainEqual(expect.objectContaining({ key: 'deliverer-damage', holder: nextEvey }));
  expect(opening.snapshot.modifiers).not.toContainEqual(expect.objectContaining({ key: 'deliverer-damage', holder: battleEvent.id }));
});

it('isolates per-attack, per-target and per-event reactions across runtimes', () => {
  const strike: Step = { kind: 'attack', attack: { actor: 'evernight', category: 'basic', element: 'ice',
    label: 'multi', hits: [1, 2].map(() => ({ targets: ['enemy', 'second'], flat: 100, crit: false })) } };
  const base = scenario(build, [strike, strike]);
  const fixture: BattleDefinition = { ...base, entities: [...base.entities, { ...base.entities[1]!, id: 'second', slot: 2 }],
    fieldListeners: ['attack', 'target', 'event'].map(key => ({
      kind: 'hpChanged',
      ...(key === 'event' ? {} : { oncePerAttack: (fact: Fact) => ({ source: 'evernight', effect: key,
        ...(key === 'target' ? { target: fact.target! } : {}) }) }),
      run: fact => fact.target === 'enemy' || fact.target === 'second'
        ? [{ kind: 'counter', entity: 'evernight', key, amount: 1 }] : [],
    })) };
  for (const battle of [new BattleRuntime(fixture), new BattleRuntime(fixture)]) {
    expect(battle.advance().diagnostic).toBeUndefined();
    expect(battle.checkpoint('checkpoint:system:opening')!.snapshot.entities[0]!.counters)
      .toMatchObject({ attack: 2, target: 4, event: 8 });
  }
});

it.each([1, 3000])('awards E2 memoria once for Griffin 402301001 at %i HP', floor => {
  const scene = createScenarioDefinition('remembrance-moc');
  const griffin = scene.profiles.find(p => p.id === 'griffin')!.skills[0]!;
  expect(String(griffin.id)).toBe('402301001');
  const battle = new BattleRuntime({ ...scene, opening: [...scene.opening,
    { kind: 'loseHp', source: evey, target: evey, amount: 10000, floor },
    { kind: 'compute', run(view) {
      expect(griffin.legal!(view, 'griffin')).toBe(true);
      expect(griffin.targets!(view, 'griffin').some(x => x.id === evey)).toBe(true);
      return griffin.plan(view, 'griffin', evey);
    } }] }, { seed: 1 });
  const state = battle.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  expect(state.entities.find(x => x.definition.id === evey)!.hp === 0).toBe(floor === 1);
  expect(attackGains(battle)).toEqual([4]);
});

function attackGains(battle: BattleRuntime) {
  return battle.history().filter(e => e.kind === 'event' && e.context.attack && e.label === 'resourceChanged')
    .map(e => (e.detail as Fact).resource).filter(r => r?.key === 'memoria').map(r => r!.after - r!.before);
}

it.each([[100, 100], [100, 1_000_000], [1_000_000, 100]])('counts a two-hit attack once (%i, %i)', (a, b) => {
  const battle = new BattleRuntime(scenario(build, [{ kind: 'attack', attack: {
    actor: 'enemy', category: 'basic', label: 'probe', element: 'wind',
    hits: [a, b].map(flat => ({ targets: [evey], flat, crit: false })),
  } }]));
  const state = battle.advance();
  expect(state.diagnostic).toBeUndefined();
  expect(attackGains(battle)).toEqual([4]);
});

it('settles Rainbow once for Evey and ignores unrelated attacks', () => {
  const fixture = scenario(build, [
    { kind: 'skillUse', use: { actor: build.id, skill: 'skill', category: 'skill', execute: () => [] } },
    ...['evernight', evey, evey].map((actor): Step => ({
      kind: 'attack', attack: { actor, category: 'basic', label: actor, element: 'ice',
        hits: [1, 2].map(() => ({ targets: ['enemy'], flat: 100, crit: false })) },
    })),
  ]);
  const lightCone = (data.players.find(p => p.id === 'hyacine') as PlayerData).lightCone!;
  const behaviors = composeEquipment({ ...build, lightCone }).filter(b => b.id === 'cone/23042');
  const battle = new BattleRuntime({ ...fixture, profiles: fixture.profiles.map(p =>
    p.id === build.id ? { ...p, behaviors } : p) });
  expect(battle.advance().diagnostic).toBeUndefined();
  const opening = battle.checkpoint('checkpoint:system:opening')!;
  expect(opening.snapshot.entities[0]!.counters['cone-hp']).toBe(0);
  const hits = battle.history().filter(e => e.kind === 'damage' && e.sequence <= opening.trace);
  expect(hits.map(e => e.label)).toEqual(['evernight', 'evernight', evey, evey, '愿虹光永驻天空·附加伤害', evey, evey]);
  expect(hits[4]!.detail).toMatchObject({ actor: evey, target: 'enemy' });
});

it.each([1, 5])('keeps Rainbow ledgers and refreshed vulnerabilities independent at rank %i', rank => {
  const lightCone = (data.players.find(p => p.id === 'hyacine') as PlayerData).lightCone!;
  const use = (actor: string): Step => ({ kind: 'skillUse', use: {
    actor, skill: 'renamed', category: 'extra', gameplayType: 'servant', execute: () => [],
  } });
  const fixture = scenario(build, [
    { kind: 'counter', entity: build.id, key: 'cone-hp', amount: 100 },
    { kind: 'counter', entity: 'other', key: 'cone-hp', amount: 200 },
    use(evey), use('spirit'), use('spirit'),
  ]);
  const owner = fixture.entities[0]!;
  const equipment = (id: string, level: number) => composeEquipment({ ...build, id,
    lightCone: { ...lightCone, rank: level, params: level === 1 ? lightCone.params : [0.3, 0.02, 0, 0.36, 2, 5] } })
    .filter(b => b.id === 'cone/23042');
  const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities,
    { ...owner, id: 'other', slot: 2, profile: 'other', natural: false },
    { ...owner, id: 'spirit', slot: 3, profile: 'spirit', summoner: 'other', natural: false }],
    profiles: [...fixture.profiles.map(p => p.id === build.id ? { ...p, behaviors: equipment(build.id, 1) } : p),
      { id: 'other', skills: [], behaviors: equipment('other', rank) }, { id: 'spirit', skills: [] }] });
  const state = battle.advance();
  expect(state.diagnostic).toBeUndefined();
  const snapshot = battle.checkpoint('checkpoint:system:opening')!.snapshot;
  expect(snapshot.modifiers.filter(m => m.key === 'cone-vulnerability')).toMatchObject([
    { holder: 'enemy', source: build.id, damageTaken: { vulnerabilities: 0.18 } },
    { holder: 'enemy', source: 'other', damageTaken: { vulnerabilities: rank === 1 ? 0.18 : 0.36 } },
  ]);
  for (const [id, amount] of [[build.id, 100], ['other', 200]] as const) {
    expect(snapshot.entities.find(e => e.definition.id === id)!.counters['cone-hp']).toBe(amount);
  }
});

it('observes each actual Eater clamp without borrowing an attack identity', () => {
  const stage = createScenarioDefinition('remembrance-black-echo-moc');
  const eater = stage.profiles.find(p => p.id === 'eater')!;
  const devour = eater.skills.find(s => s.id === '502302002')!;
  const base = scenario();
  const runtime = new BattleRuntime({ ...base,
    entities: [base.entities[0]!, { ...stage.entities.find(e => e.id === 'eater')!, natural: false }],
    profiles: [...base.profiles, eater],
    opening: [{ kind: 'compute', run: view => [1, 2].map(() => ({
      kind: 'loseHp', source: build.id, target: build.id, amount: view.stat(build.id, 'hp') * 0.07605,
    })) }, { kind: 'compute', run: view => devour.plan(view, eater.id) }],
  });
  expect(runtime.advance().diagnostic).toBeUndefined();
  const events = runtime.history().filter(e => e.kind === 'event').map(e => e.detail as Fact);
  const clamps = events.filter(e => e.hp?.kind === 'recoveryLimit' && e.kind === 'hpChanged');
  const gains = events.filter(e => e.resource?.key === 'memoria' && e.kind === 'resourceChanged');
  expect(gains.map(e => e.resource!.after)).toEqual([4, 8, 12, 16, 20, 24, 28]);
  expect(gains.slice(2).map(e => e.cause)).toEqual(clamps.map(e => e.id));
});

it.each([[1, true], [2, false], [2, true]] as const)(
  'uses only active 23049 contributions at rank %i (second active %s)', (rank, activate) => {
    const use = (actor: string): Step => ({ kind: 'skillUse', use: {
      actor, skill: 'probe', category: 'extra', gameplayType: 'servant', execute: () => [],
    } });
    const fixture = scenario(build, [
      use(evey), ...(activate ? [use('spirit')] : []),
      { kind: 'attack', attack: { label: 'nightfall', actor: evey, category: 'skill', element: 'ice',
        hits: [{ targets: ['enemy'], flat: 1000, crit: false }] } },
    ]);
    const owner = fixture.entities[0]!;
    const behavior = (id: string, rank: number) => composeEquipment({ ...build, id, relicSets: [],
      lightCone: { id: 23049, path: 'Memory', level: 80, rank,
        params: rank === 1 ? [0.3, 0.2, 0.3, 8] : [0.375, 0.225, 0.375, 10] } });
    const battle = new BattleRuntime({ ...fixture, entities: [...fixture.entities,
      { ...owner, id: 'other', slot: 2, profile: 'other', natural: false },
      { ...owner, id: 'spirit', slot: 3, profile: 'spirit', summoner: 'other', natural: false }],
      profiles: [...fixture.profiles.map(p => p.id === build.id ? { ...p, behaviors: behavior(build.id, 1) } : p),
        { id: 'other', skills: [], behaviors: behavior('other', rank) }, { id: 'spirit', skills: [] }] });
    const state = battle.advance();
    expect(state.diagnostic).toBeUndefined();
    const hit = battle.history().find(e => e.kind === 'damage' && e.label === 'nightfall')!.detail as DamageTrace;
    expect(hit.result.defense.ignore).toBeCloseTo(activate && rank === 2 ? 0.225 : 0.2);
  });
