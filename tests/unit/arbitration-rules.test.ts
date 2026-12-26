import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { arbitrationRageLayers, composeArbitrationEffects, rageListeners } from '../../src/battle/profiles/arbitration-effects.js';
import { stellaronSamProfile } from '../../src/battle/profiles/arbitration-knight.js';
import { instant, punchline } from '../../src/battle/profiles/elation.js';
import { stageCatalog } from '../../src/battle/stage-catalog.js';
import { advanceSolver, applySolverAction } from '../../src/battle/solver-driver.js';
import type { BattleDefinition, EntityDefinition, Step } from '../../src/battle/types.js';

function unit(id: string, team: EntityDefinition['team'], options: Partial<EntityDefinition> = {}): EntityDefinition {
  return { id, name: id, slot: 1, team, profile: team, level: 80, natural: team === 'ally',
    stats: { hp: { mode: 'total', effective: 1000 }, def: { mode: 'split', white: 0, convertible: 0, converted: 0 },
      spd: { mode: 'split', white: 100, convertible: 100, converted: 0 } }, ...options };
}

const timing = { firstCycleAV: 300, subsequentCycleAV: 100, resetCycleOnWave: false, resetActionsOnWave: false };
const wait = { id: 'wait', name: 'Wait', category: 'basic' as const, plan: () => [] };

function definition(limit: number, opening: Step[] = []): BattleDefinition {
  return { id: 'arbitration-fixture', version: '1', entities: [unit('ally', 'ally'), unit('enemy', 'enemy')], opening,
    stageTiming: timing, nodeObjective: { kind: 'complete-waves', waves: 1, timeLimit: { kind: 'action-value', max: limit } },
    points: 0, pointLimit: 5, profiles: [{ id: 'ally', skills: [wait, {
      id: 'finish', name: 'Finish', category: 'skill',
      plan: view => view.entities.filter(e => e.definition.team === 'enemy' && e.hp > 0)
        .map(({ definition }) => ({ kind: 'fixedDamage', source: 'ally', target: definition.id, amount: 1000 })),
    }] }, { id: 'enemy', skills: [] }] };
}

function submit(runtime: BattleRuntime, skill = 'wait') {
  const snapshot = runtime.advance();
  expect(snapshot.status).toBe('waiting');
  runtime.submit(snapshot.window!.id, skill);
  return snapshot;
}

describe('Arbitration countdown', () => {
  it.each([[500, 2], [900, 6]])('allows exact AV %d actions in the final cycle', (limit, lastCycle) => {
    const normal = new BattleRuntime(definition(limit));
    const expected = Array.from({ length: limit / 100 }, (_, i) => ({ av: 100 * (i + 1), cycle: Math.max(0, i - 2) }));
    const observed = expected.map(() => submit(normal));
    expect(observed.map(({ av, cycle }) => ({ av, cycle }))).toEqual(expected);
    expect(normal.advance().gameTimer).toEqual({ limitAV: limit, remainingAV: 0, expired: true });
    expect(normal.nodeResult()).toEqual({ status: 'lost', reason: 'game-time-limit', wavesCleared: 0, cycle: lastCycle, actionValue: limit });
    expect(() => normal.submit(observed.at(-1)!.window!.id, 'finish')).toThrow();
    expect(BattleRuntime.replay(definition(limit), normal.exportReplay()).nodeResult()).toEqual(normal.nodeResult());

    const winner = new BattleRuntime(definition(limit));
    for (let i = 0; i < expected.length - 1; i++) submit(winner);
    expect(submit(winner, 'finish')).toMatchObject({ av: limit, cycle: lastCycle });
    expect(winner.advance().gameTimer).toMatchObject({ remainingAV: 0, expired: false });
    expect(winner.nodeResult()).toMatchObject({ status: 'won', cycle: lastCycle, actionValue: limit });
  });

  it.each([100, 300, 400])('preserves timer and ally slots across a clear at AV %d', waveEnd => {
    const stage = definition(500);
    const follower = unit('servant', 'ally', { initialAgRatio: 4.5, slot: 2, summoner: 'ally', profile: 'servant' });
    const runtime = new BattleRuntime({ ...stage, entities: [...stage.entities, follower],
      profiles: [...stage.profiles, { id: 'servant', skills: [wait], autoSelectSkill: true }],
      nextWaves: [{ entities: [unit('wave-two', 'enemy', { natural: true, initialAgRatio: 2 })] }],
      nodeObjective: { kind: 'complete-waves', waves: 2, timeLimit: { kind: 'action-value', max: 500 } } });
    for (let i = 100; i < waveEnd; i += 100) submit(runtime);
    submit(runtime, 'finish');
    const next = runtime.advance();
    expect(next).toMatchObject({ wave: 2, av: waveEnd + 100, cycle: Math.max(0, (waveEnd - 200) / 100) });
    const allyFollower = next.queue.find(slot => slot.entity === 'servant');
    if (waveEnd < 400) expect(allyFollower?.remainingAV).toBe(450 - next.av);
    expect(next.queue.find(slot => slot.entity === 'wave-two')?.remainingAV).toBe(100);
  });

  it('stops the solver at the game-time defeat after stepping the final legal window', () => {
    const runtime = new BattleRuntime(definition(500));
    for (let i = 0; i < 5; i++) {
      const decision = advanceSolver(runtime);
      expect(decision.kind).toBe('decision');
      if (decision.kind !== 'decision') throw new Error('Missing player window');
      applySolverAction(runtime, decision.actions.find(action => action.kind === 'choose' && action.selected === 'wait')!);
    }
    expect(advanceSolver(runtime)).toMatchObject({ kind: 'terminal', result: {
      status: 'lost', reason: 'game-time-limit', actionValue: 500, cycle: 2,
    } });
  });

  it('keeps a search AV budget independent from the node countdown', () => {
    const runtime = new BattleRuntime({ ...definition(500), nodeActionBudget: 450 });
    for (let i = 0; i < 4; i++) submit(runtime);
    expect(runtime.advance().gameTimer).toEqual({ limitAV: 500, remainingAV: 50, expired: false });
    expect(runtime.nodeResult()).toMatchObject({ status: 'stopped', reason: 'action-budget', actionValue: 450 });
  });
});

describe('Arbitration effects', () => {
  it('updates the source at 3T and grants the current layers to units created later', () => {
    const base = definition(900);
    const runtime = new BattleRuntime({ ...base,
      fieldListeners: rageListeners({ firstCycle: 3, increment: 0.5 }),
      profiles: [{ id: 'ally', skills: [wait, { id: 'summon', name: 'Summon', category: 'skill',
        plan: () => [{ kind: 'spawn', entity: unit('summon', 'ally', { natural: false, summoner: 'ally', slot: 2 }) }] }] },
      base.profiles[1]!],
    });
    for (let i = 1; i <= 5; i++) expect(submit(runtime).fieldResources?.[arbitrationRageLayers]).toBeUndefined();
    expect(submit(runtime, 'summon')).toMatchObject({ av: 600, fieldResources: { [arbitrationRageLayers]: 1 } });
    expect(submit(runtime).modifiers).toEqual(expect.arrayContaining(['ally', 'summon'].map(holder =>
      expect.objectContaining({ holder, stacks: 2, damageDealt: { original: 2 } }))));
    expect(submit(runtime).fieldResources?.[arbitrationRageLayers]).toBe(3);
    expect(submit(runtime).fieldResources?.[arbitrationRageLayers]).toBe(4);
    expect(runtime.advance().status).toBe('defeat');
  });

  it('multiplies normal, additional, DoT and Elation once and leaves true damage unchanged', () => {
    const base = definition(900);
    const hits: Step[] = [
      { kind: 'attack', attack: { actor: 'ally', category: 'skill', label: 'regular', element: 'fire',
        hits: [{ targets: ['enemy'], flat: 100, crit: false }] } },
      { kind: 'attack', attack: { actor: 'ally', category: 'skill', label: 'additional', element: 'fire', damageKind: 'additional',
        hits: [{ targets: ['enemy'], flat: 100, crit: false }] } },
      { kind: 'attack', attack: { actor: 'ally', category: 'skill', label: 'dot', element: 'fire', damageKind: 'dot',
        hits: [{ targets: ['enemy'], flat: 100, crit: false }] } },
      { kind: 'attack', attack: { actor: 'ally', category: 'elation', label: 'elation', element: 'fire',
        hits: [{ targets: ['enemy'], elation: { skillMultiplier: 1, effectivePunchline: 10 }, crit: false }] } },
      { kind: 'attack', attack: { actor: 'ally', category: 'skill', label: 'true', element: 'fire', trueDamage: true,
        hits: [{ targets: ['enemy'], flat: 100, crit: false }] } },
    ];
    const run = (rage: boolean) => {
      const runtime = new BattleRuntime({ ...base, entities: [base.entities[0]!, unit('enemy', 'enemy', {
        stats: { ...base.entities[1]!.stats, hp: { mode: 'total', effective: 100_000 } },
      })], profiles: [{ id: 'ally', skills: [wait, {
        id: 'strike', name: 'Strike', category: 'skill', plan: () => hits,
      }] }, base.profiles[1]!], fieldListeners: rage ? rageListeners({ firstCycle: 3, increment: 0.5 }) : [] });
      for (let i = 0; i < 6; i++) submit(runtime);
      submit(runtime, 'strike');
      runtime.advance();
      return runtime.history().filter(event => event.kind === 'damage')
        .map(event => (event.detail as import('../../src/battle/types.js').BattleDamageTrace).result.damage);
    };
    const original = run(false), boosted = run(true);
    expect(original).toHaveLength(5);
    expect(boosted).toEqual(original.map((damage, index) => index === 4 ? damage : damage * 2));
  });

  it('pays Knight blood at turn start and applies King speed modifiers to the selected extremes', () => {
    const knight = stageCatalog.lookup(30512011);
    const king = stageCatalog.lookup(30512021);
    if (!knight.ok || !king.ok) throw new Error('Missing Arbitration stages');
    const bleed = composeArbitrationEffects(knight.value.effects!);
    const bled = new BattleRuntime({ ...definition(900), fieldListeners: bleed.listeners! }).advance();
    expect(bled.entities.find(unit => unit.definition.id === 'ally')?.hp).toBe(500);

    const base = definition(900);
    const other = unit('other', 'ally', { slot: 2, stats: { ...base.entities[0]!.stats,
      spd: { mode: 'split', white: 80, convertible: 80, converted: 0 },
    } });
    const speed = composeArbitrationEffects(king.value.effects!.filter(effect => effect.id === 3033051));
    const sped = new BattleRuntime({ ...base, entities: [...base.entities, other],
      opening: speed.entry!.flatMap(entry => entry.steps) }).advance();
    expect(sped.active).toBe('other');
    expect(sped.av).toBeCloseTo(10_000 / 92);
    expect(sped.queue.find(slot => slot.entity === 'ally')?.remainingAV).toBeCloseTo(10_000 / 80 - sped.av);
  });

  it.each([[30512021, 3033051, 100], [30512022, 3033052, 125]])(
    'uses ascending party slots for both speed sort directions in Stage %d', (stageId, effectId, secondActionAV) => {
      const stage = stageCatalog.lookup(stageId);
      if (!stage.ok) throw new Error('Missing King');
      const speed = composeArbitrationEffects(stage.value.effects!.filter(effect => effect.id === effectId));
      const base = definition(900);
      const runtime = new BattleRuntime({ ...base, entities: [
        unit('third', 'ally', { slot: 3 }), unit('second', 'ally', { slot: 2 }), ...base.entities,
      ], opening: speed.entry!.flatMap(entry => entry.steps) });
      const snapshot = runtime.advance();
      expect(snapshot.av).toBe(100);
      expect(snapshot.active).toBe('third');
      expect(snapshot.queue.find(slot => slot.entity === 'ally')?.remainingAV).toBeCloseTo(10_000 / 95 - 100);
      expect(snapshot.queue.find(slot => slot.entity === 'second')?.remainingAV).toBe(secondActionAV - 100);
    },
  );

  it.each([[3033096, 'basic', 0.6], [3033066, 'skill', 0.5]] as const)(
    'applies quadrant %i to the matching attack category', (id, category, penetration) => {
      const king = stageCatalog.lookup(30512021);
      if (!king.ok) throw new Error('Missing King');
      const profile = composeArbitrationEffects(king.value.quadrantOptions!.filter(effect => effect.id === id));
      const base = definition(900);
      const otherCategory = category === 'basic' ? 'skill' : 'basic';
      const runtime = new BattleRuntime({ ...base, entities: [
        { ...base.entities[0]!, avatarId: 1308 }, { ...base.entities[1]!, resistances: { fire: 0.6 } },
      ], fieldListeners: profile.listeners!, opening: [
        ...profile.entry!.flatMap(entry => entry.steps),
        ...([category, otherCategory] as const).map((category): Step => ({ kind: 'attack', attack: {
          actor: 'ally', category, label: category, element: 'fire', hits: [{ targets: ['enemy'], flat: 100, crit: false }],
        } })),
      ] });
      runtime.advance();
      const damage = runtime.history().filter(event => event.kind === 'damage')
        .map(event => (event.detail as import('../../src/battle/types.js').BattleDamageTrace).result.damage);
      expect(damage[0]).toBeCloseTo(40 + 100 * penetration);
      expect(damage[1]).toBeCloseTo(40);
    },
  );

  it('applies the Elation quadrant boost and grants punchline at the compound start', () => {
    const king = stageCatalog.lookup(30512021);
    if (!king.ok) throw new Error('Missing King');
    const profile = composeArbitrationEffects(king.value.quadrantOptions!.filter(effect => effect.id === 3033060));
    const base = definition(900);
    const run = (active: boolean) => {
      const runtime = new BattleRuntime({ ...base, profiles: [...base.profiles, { id: 'neutral', skills: [] }],
        entities: [...base.entities, unit('aha', 'neutral', { battleEvent: true })],
        fieldListeners: active ? profile.listeners! : [], opening: [instant([]), { kind: 'attack', attack: {
          actor: 'ally', category: 'elation', label: 'Elation', element: 'fire',
          hits: [{ targets: ['enemy'], elation: { skillMultiplier: 1, effectivePunchline: 0 }, crit: false }],
        } }],
      });
      runtime.advance();
      return runtime.history();
    };
    const baseHistory = run(false), activeHistory = run(true);
    expect(activeHistory.find(event => event.label === 'resourceChanged' &&
      (event.detail as import('../../src/battle/types.js').Fact).resource?.key === punchline)?.detail).toMatchObject({
      resource: { after: 10, reason: 'elation-start' },
    });
    const damage = (history: typeof baseHistory) =>
      (history.find(event => event.kind === 'damage')?.detail as import('../../src/battle/types.js').BattleDamageTrace).result.damage;
    expect(damage(activeHistory)).toBeCloseTo(damage(baseHistory) * 1.5);
  });

  it('combines hard King opening HP loss and armor and spends one layer for a multihit attack', () => {
    const stage = stageCatalog.lookup(30512022);
    if (!stage.ok) throw new Error('Missing Hard King');
    const effects = composeArbitrationEffects(stage.value.effects!);
    const base = definition(500);
    const strike = { kind: 'attack' as const, attack: { actor: 'ally', category: 'basic' as const, label: 'Two hits',
      element: 'fire' as const, hits: Array.from({ length: 2 }, () => ({ targets: ['enemy'], flat: 100, crit: false })) } };
    const runtime = new BattleRuntime({ ...base, fieldListeners: effects.listeners!,
      opening: [...effects.entry!.flatMap(entry => entry.steps), strike] });
    const view = runtime.advance();
    expect(view.entities.find(e => e.definition.id === 'ally')?.hp).toBe(300);
    expect(view.entities.find(e => e.definition.id === 'enemy')?.hp).toBeCloseTo(920);
    expect(view.modifiers.find(m => m.holder === 'enemy')).toMatchObject({ stacks: 19, damageTaken: { reductions: 0.57 } });
  });
});

it('resolves nonlethal SAM fuel damage before an attack against another enemy and converts the actual damage', () => {
  const stage = stageCatalog.lookup(30512011);
  if (!stage.ok) throw new Error('Missing Knight I');
  const data = stage.value.occurrences.find(occurrence => occurrence.monsterId === 3024020)!.data;
  const base = definition(900);
  const sam = unit(data.id, 'enemy', { profile: data.id, slot: 2, toughness: 100,
    stats: { ...base.entities[1]!.stats, atk: { mode: 'total', effective: 1000 } },
  });
  const runtime = new BattleRuntime({ ...base, points: 1, entities: [...base.entities, sam],
    profiles: [{ id: 'ally', skills: [wait, {
      id: 'paid', name: 'Paid attack', category: 'skill',
      pay: () => [{ kind: 'points', actor: 'ally', amount: -1 }],
      plan: () => [{ kind: 'attack', attack: { actor: 'ally', category: 'skill', label: 'Paid attack',
        element: 'fire', hits: [{ targets: ['enemy'], flat: 200, crit: false }],
      } }],
    }] }, base.profiles[1]!, stellaronSamProfile(data)],
    opening: [{ kind: 'modifier', modifier: { id: 'sam-test-mode', key: 'sam-secondary-combustion',
      name: '次级燃烧', source: sam.id, holder: sam.id, stacks: 5 } },
    { kind: 'modifier', modifier: { id: 'enemy-shield', key: 'shield', name: 'Shield',
      source: 'enemy', holder: 'enemy', hpShield: 50 } }],
  });
  submit(runtime, 'paid');
  const snapshot = runtime.advance();
  expect(snapshot.entities.find(entity => entity.definition.id === 'ally')?.hp).toBe(1);
  expect(snapshot.entities.find(entity => entity.definition.id === 'enemy')?.hp).toBe(805);
  expect(snapshot.entities.find(entity => entity.definition.id === sam.id)?.hp).toBe(1000);
  const facts = runtime.history();
  const burn = facts.findIndex(event => event.kind === 'damage' && event.detail &&
    (event.detail as import('../../src/battle/types.js').BattleDamageTrace).actor === sam.id);
  const paid = facts.findIndex(event => event.kind === 'damage' && event.label === 'Paid attack');
  expect(burn).toBeGreaterThan(-1);
  expect(burn).toBeLessThan(paid);
  expect(facts.find(event => event.kind === 'event' && event.label === 'fixedDamage')?.detail)
    .toMatchObject({ element: 'fire', amount: 45 });
});
