import { expect, it } from 'vitest';
import { countEnemyOccupants } from '../../src/battle/formation.js';
import { fallenOpening, fallenProfiles } from '../../src/battle/profiles/fallen.js';
import { enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { cleanDebuffs } from '../../src/battle/profiles/queries.js';
import { composeEquipment } from '../../src/battle/profiles/equipment.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { projectSimulationPoints } from '../../src/battle/verification.js';
import stage from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import type { EnemyData, PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, Fact } from '../../src/battle/types.js';

const wave = stage.waves[1]!;
const fallen = wave.enemies![0] as EnemyData;
const sprout = wave.summons![0] as EnemyData;
const summonEvent = wave.summonEvent!;
const definition: BattleDefinition = {
  id: 'fallen-phase-one', version: 'test', points: 3, pointLimit: 5, enemyCapacity: 5,
  entities: [
    { id: 'test', name: '测试单位', profile: 'test', team: 'ally', slot: 1, level: 80, initialAgRatio: 0, stats: {
      hp: { mode: 'split', white: 50_000, convertible: 50_000, converted: 0 },
      spd: { mode: 'total', effective: 1000 },
      def: { mode: 'split', white: 1000, convertible: 1000, converted: 0 },
    } }, { ...enemyDefinition(fallen, 1), natural: false, phaseHp: [fallen.hp * 2] },
  ],
  profiles: [...fallenProfiles(fallen, sprout), { id: 'test', skills: [{
    id: 'bash', name: '测试多段', category: 'basic', plan: () => [{ kind: 'attack', attack: { actor: 'test', label: '测试多段',
      category: 'basic', element: 'ice', trueDamage: true, hits: [
        { targets: [fallen.id], flat: fallen.hp * 2 }, { targets: [fallen.id], flat: fallen.hp * 2 },
      ] } }],
  }, {
    id: 'shield-probe', name: '测试屏障', category: 'basic', plan: () => [false, true].map(elationDamage => ({
      kind: 'attack', attack: { actor: 'test', label: '测试屏障', category: 'extra', damageKind: 'additional',
        element: 'quantum', hits: [{ targets: [fallen.id], crit: false,
          ...(elationDamage ? { elation: { skillMultiplier: 1, effectivePunchline: 0 } } : { flat: 7535.107 }) }] },
    })),
  }] }],
  opening: fallenOpening(fallen, sprout, summonEvent.speed),
};

it('creates two distinct sprouts and an independent summon action without using an enemy slot', () => {
  const runtime = new BattleRuntime(definition);
  expect(runtime.advance().window?.actor).toBe('test');
  const snapshot = runtime.checkpoint('checkpoint:system:opening')!.snapshot;
  expect(snapshot.entities.filter(({ definition }) => definition.summoner === fallen.id).map(({ definition }) => definition.id))
    .toEqual(['sprout:1', 'sprout:2']);
  expect(countEnemyOccupants(snapshot.entities)).toBe(3);
  const summon = snapshot.queue.find(({ entity }) => entity === 'fallen-spawn-event');
  expect(summon?.effectiveSpeed).toBe(132);
  expect(summon?.remainingAV).toBeCloseTo(10_000 / 132);
  expect(snapshot.queue.map(({ entity }) => entity)).not.toContain(fallen.id);
});

it('resolves Ica’s cone damage on the original targets before settling sprout deaths', () => {
  const hyacine = stage.players[2] as PlayerData;
  const owner = { ...definition.entities[0]!, id: hyacine.id, profile: hyacine.id, slot: 2, natural: false };
  const ica = { ...owner, id: 'ica:1', profile: 'ica', slot: 3, summoner: owner.id, element: 'wind' as const };
  const targets = ['sprout:1', 'sprout:2'];
  const battle = new BattleRuntime({ ...definition, entities: [...definition.entities, owner, ica], profiles: [
    ...definition.profiles, { id: owner.profile, skills: [], behaviors: composeEquipment(hyacine)
      .filter(({ id }) => id === 'cone/23042') },
    { id: ica.profile, skills: [] },
  ], opening: [...definition.opening, { kind: 'skillUse', use: {
    actor: owner.id, skill: 'skill', category: 'skill', execute: () => [{ kind: 'attack', attack: {
      actor: ica.id, label: '群攻', category: 'extra', element: 'wind', deferDefeat: true,
      hits: [{ targets, flat: sprout.hp * 5, crit: false }],
    } }],
  } }] });
  expect(battle.advance().diagnostic).toBeUndefined();
  const history = battle.history();
  const cone = history.filter(({ kind, label }) => kind === 'damage' && label === '愿虹光永驻天空·附加伤害');
  expect(cone.map(({ detail }) => detail)).toEqual(targets.map(target => expect.objectContaining({
    target, targetPendingDefeat: true, hpBefore: 0, hpAfter: 0,
  })));
  const deaths = history.filter(({ kind, label }) => kind === 'event' && label === 'entityDied');
  expect(deaths.map(({ detail }) => (detail as Fact).target)).toEqual(targets);
  expect(deaths[0]!.sequence).toBeGreaterThan(cone.at(-1)!.sequence);
});

it('胚芽攻击轮因幻身无可选目标而改为治疗，目标恢复后仍先治疗再攻击', () => {
  const [ally, boss] = definition.entities;
  const actor = 'sprout:1';
  const runtime = new BattleRuntime({ ...definition,
    entities: [
      { ...ally!, initialAgRatio: 1, stats: { ...ally!.stats, spd: { mode: 'split', white: 80, convertible: 80, converted: 0 } } },
      boss!, { ...enemyDefinition(sprout, 2, actor, fallen.id), initialAgRatio: 0 },
    ],
    opening: [
      { kind: 'counter', entity: actor, key: 'sprout-attack-next', amount: 1, set: true },
      { kind: 'modifier', modifier: { id: 'phantom', key: 'fallen-phantom', source: fallen.id, holder: ally!.id, name: '幻身' } },
    ],
    fieldListeners: [{ kind: 'skillEnded', run: (fact, view) =>
      fact.actor === actor && view.modifiers.some(m => m.id === 'phantom')
        ? [{ kind: 'removeModifier', id: 'phantom', reason: 'test' }] : [] }],
  }, { mode: 'seeded', seed: 1 });
  const snapshot = runtime.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  expect(snapshot.window?.actor).toBe(ally!.id);
  // The event log records modifier IDs rather than the live modifier objects.
  type LoggedEvent = Pick<Fact, 'kind' | 'actor' | 'skill'> & { modifier?: string };
  const events = runtime.history().filter(row => row.kind === 'event').map(row => row.detail as LoggedEvent);
  const moves = events.filter(event => event.actor === actor && event.kind === 'skillStarted');
  expect(moves.map(event => event.skill)).toEqual(['heal', 'heal', 'bite']);
  const removed = events.findIndex(event => event.kind === 'modifierRemoved' && event.modifier === 'phantom');
  expect(removed).toBeGreaterThan(events.indexOf(moves[0]!));
  expect(removed).toBeLessThan(events.indexOf(moves[1]!));
});

it('can steer a sprout to attack instead of healing when both skills have valid targets', () => {
  const [ally, ...enemies] = definition.entities;
  const battle = new BattleRuntime({ ...definition, enemySteering: true,
    entities: [{ ...ally!, initialAgRatio: 1, stats: { ...ally!.stats,
      spd: { mode: 'split', white: 100, convertible: 100, converted: 0 } } }, ...enemies],
    profiles: definition.profiles.map(profile => profile.id === ally!.profile ? { ...profile,
      skills: [{ id: 'wait', name: '等待', category: 'basic', plan: () => [
        { kind: 'heal', source: ally!.id, target: ally!.id, amount: 50_000 },
      ] }] } : profile),
  });
  const choice = battle.advance();
  expect(choice.window).toMatchObject({ kind: 'enemy', actor: 'sprout:1', aiOptions: ['heal'] });
  expect(choice.window?.options.map(({ id }) => id)).toEqual(['heal', 'bite']);
  battle.submit(choice.window!.id, 'bite');
  const attacked = battle.advance();
  expect(attacked.status, attacked.diagnostic).toBe('waiting');
  expect(battle.history().some(({ context, label }) => context.actor === 'sprout:1' && label === '拔芽击仔')).toBe(true);
  const slow = attacked.modifiers.find(({ key, holder }) => key === 'sprout-slow' && holder === ally!.id);
  expect(slow).toMatchObject({ dispellable: false, lifetime: { turns: 3 } });
  expect(battle.inspectEntity(ally!.id).entity).toMatchObject({ hp: 45_000, maxHp: 50_000 });
  expect(battle.inspectEntity(ally!.id).effects).toContainEqual(expect.objectContaining({
    name: '源质吞噬', stacks: 1, values: [{ label: '可回复生命上限降低', value: 0.1, format: 'percent' }],
  }));
  const clipped = battle.history().find(({ kind, label, detail }) => kind === 'event' && label === 'hpChanged' &&
    (detail as Fact).hp?.kind === 'recoveryLimit');
  expect((clipped?.detail as Fact).hp).toMatchObject({ after: 45_000 });
  expect(cleanDebuffs(attacked, ally!.id, 'debuff', 1).map(step => step.kind === 'removeModifier' && step.id))
    .toEqual([expect.stringContaining('fallen-corrosion')]);
  let snapshot = attacked;
  for (const remaining of [2, 1, 0]) {
    for (let steps = 0; snapshot.window?.actor !== ally!.id && steps < 20; steps++) {
      const { window } = snapshot;
      if (!window) throw new Error(snapshot.diagnostic ?? snapshot.status);
      battle.submit(window.id, window.kind === 'enemy' ? 'heal' : window.options[0]!.id);
      snapshot = battle.advance();
    }
    expect(snapshot.window).toMatchObject({ kind: 'skill', actor: ally!.id });
    battle.submit(snapshot.window!.id, 'wait');
    snapshot = battle.advance();
    expect(snapshot.modifiers.find(({ id }) => id === slow?.id)?.lifetime?.turns ?? 0).toBe(remaining);
    expect(battle.inspectEntity(ally!.id).entity.hp).toBe(45_000);
  }
});

it('finishes the triggering attack before entering the shield ritual, which reduces ordinary hits only', () => {
  const runtime = new BattleRuntime(definition, { mode: 'seeded', seed: 1 });
  const window = runtime.advance().window!;
  expect(window.actor).toBe('test');
  runtime.submit(window.id, 'bash');
  for (let step = 0; step < 200; step++) {
    const snapshot = runtime.step();
    if (runtime.history().some(({ kind, label }) => kind === 'requestCompleted' && label === '集群连带应激')) break;
    if (snapshot.status !== 'running') throw new Error(snapshot.diagnostic ?? snapshot.window?.label ?? snapshot.status);
  }
  const boss = runtime.inspectEntity(fallen.id);
  expect(boss.entity.hp).toBeCloseTo(0.3 * fallen.hp, 6);
  expect(boss.entity.phase).toBe(1);
  expect(boss.entity.toughnessLocked).toBe(true);
  expect(boss.resources.find(({ id }) => id === 'fallen-shield')?.value).toBeCloseTo(0.65 * fallen.hp, 6);
  const attacks = runtime.history().filter(({ kind, label }) => kind === 'damage' && label === '测试多段');
  expect(attacks).toHaveLength(2);
  expect(runtime.history().find(({ kind, label }) => kind === 'requestStarted' && label === '集群连带应激')?.sequence)
    .toBeGreaterThan(attacks[1]!.sequence);

  const next = runtime.advance().window!;
  expect(next.actor).toBe('test');
  const barrier = () => runtime.inspectEntity(fallen.id).resources.find(({ id }) => id === 'fallen-shield')!.value;
  const before = barrier();
  runtime.submit(next.id, 'shield-probe');
  runtime.advance();
  const [regular, elation] = runtime.history().filter(({ kind, label }) => kind === 'damage' && label === '测试屏障')
    .map(({ detail }) => (detail as DamageTrace).result.damage);
  expect(regular).toBeCloseTo(elation! * 0.25, 6);
  expect(before - barrier()).toBeCloseTo(regular! + elation!, 6);
});

it('heals boss HP and counts both sprouts’ fixed damage against the shield in the killing action', () => {
  const [ally, ...enemies] = definition.entities;
  const definitionWithSweep: BattleDefinition = {
    ...definition,
    entities: [{ ...ally!, stats: { ...ally!.stats, spd: { mode: 'total', effective: 110 } } }, ...enemies],
    profiles: definition.profiles.map(profile => profile.id !== 'test' ? profile : {
      ...profile, skills: [{ id: 'sweep', name: '双胚芽测试', category: 'basic', plan: view => {
        const targets = view.modifiers.some(({ key }) => key === 'fallen-shield')
          ? ['sprout:1', 'sprout:2'] : [fallen.id];
        return [{ kind: 'attack', attack: { actor: 'test', label: '双胚芽测试', category: 'basic', element: 'ice',
          trueDamage: true, hits: [{ targets, flat: fallen.hp * 0.31 }] } }];
      } }],
    }),
  };
  const runtime = new BattleRuntime(definitionWithSweep, { mode: 'seeded', seed: 1 });
  const first = runtime.advance().window!;
  runtime.submit(first.id, 'sweep');
  const second = runtime.advance().window!;
  expect(second.actor).toBe('test');
  const before = runtime.inspectEntity(fallen.id);
  const healPoints = projectSimulationPoints(runtime).filter(({ anchor }) => anchor.boundary === 'heal' && anchor.target === fallen.id);
  expect(healPoints.length).toBeGreaterThan(0);
  const events = runtime.history().filter(e => e.kind === 'event').map(e => e.detail as Fact);
  for (const source of ['sprout:1', 'sprout:2']) {
    const feedback = events.findIndex(e => e.actor === source && e.kind === 'modifierAdded' && String(e.modifier).includes('/sprout-feedback/'));
    const healing = events.findIndex(e => e.actor === source && e.target === fallen.id && e.hp?.kind === 'healing');
    expect(feedback).toBeGreaterThanOrEqual(0);
    expect(healing).toBeGreaterThan(feedback);
  }
  for (const { metrics } of healPoints) {
    expect(metrics.find(({ metric }) => metric === 'healing')?.value).toBeCloseTo(fallen.hp * 0.02);
  }
  const shield = (inspected: typeof before) => inspected.resources.find(({ id }) => id === 'fallen-shield')!.value;
  expect(shield(before)).toBeCloseTo(fallen.hp * 0.65);

  runtime.submit(second.id, 'sweep');
  runtime.advance();
  // Advancing to the next player window can now include replacement sprouts healing the boss.
  const action = runtime.actionHistory().findLast(row => row.label === '双胚芽测试')!;
  const after = runtime.inspectEntity(fallen.id, action.checkpoint!);
  const fixedDamage = fallen.hp * 0.02;
  expect(after.entity.hp).toBe(before.entity.hp);
  expect(shield(before) - shield(after)).toBeCloseTo(2 * fixedDamage);

  const points = projectSimulationPoints(runtime);
  const losses = points.filter(({ anchor }) => anchor.boundary === 'fixedDamage');
  expect(losses.map(({ anchor }) => anchor.actor)).toEqual(['sprout:1', 'sprout:2']);
  for (const { metrics } of losses) {
    expect(metrics.find(({ metric }) => metric === 'shieldAbsorbed')?.value).toBeCloseTo(fixedDamage);
  }
  const end = runtime.checkpoint(action.checkpoint!)!.snapshot;
  expect(end.entities.filter(({ definition }) => ['sprout:1', 'sprout:2'].includes(definition.id)).map(({ hp }) => hp))
    .toEqual([0, 0]);
  expect(action.targets.find(({ entity }) => entity === fallen.id)?.damage).toBeCloseTo(2 * fixedDamage);
  expect(action.damage).toBeCloseTo(2 * fallen.hp * 0.31 + 2 * fixedDamage);
  expect(points.find(({ checkpoint }) => checkpoint === action.checkpoint)?.metrics.find(({ metric }) => metric === 'actionDamage')?.value)
    .toBeCloseTo(action.damage);
});

it('passes shield overflow into HP and applies the 35% loss before the next hit', () => {
  const runtime = new BattleRuntime({ ...definition, profiles: definition.profiles.map(profile => profile.id !== 'test' ? profile : {
    ...profile, skills: [{ id: 'probe', name: '破盾测试', category: 'basic', plan: view => {
      const shield = view.modifiers.find(({ key }) => key === 'fallen-shield');
      const amounts = shield ? [shield.hpShield! + 1000, 1] : [fallen.hp * 0.31];
      return [{ kind: 'attack', attack: { actor: 'test', label: '破盾测试', category: 'basic', element: 'ice', trueDamage: true,
        hits: amounts.map(flat => ({ targets: [fallen.id], flat })) } }];
    } }],
  }) });
  const first = runtime.advance().window!;
  runtime.submit(first.id, 'probe');
  const next = runtime.advance().window!;
  expect(next.actor).toBe('test');
  expect(runtime.inspectEntity(fallen.id).resources.find(({ id }) => id === 'fallen-shield')?.value).toBeGreaterThan(0);
  runtime.submit(next.id, 'probe');
  runtime.advance();

  const hits = runtime.history().filter(({ kind, label }) => kind === 'damage' && label === '破盾测试')
    .map(({ detail }) => detail as DamageTrace);
  const [, rupture, followUp] = hits;
  expect(rupture!.hpBefore - rupture!.hpAfter).toBeCloseTo(1000);
  expect(rupture!.hpAfter - followUp!.hpBefore).toBeCloseTo(fallen.hp * 0.35);
  expect(followUp!.hpBefore - followUp!.hpAfter).toBeCloseTo(1);
  expect(rupture!.toughnessAfter).toBeGreaterThan(0);
  expect(followUp!.toughnessBefore).toBe(0);
  expect(runtime.history().filter(({ label }) => label === 'toughnessBroken')).toHaveLength(0);
});
