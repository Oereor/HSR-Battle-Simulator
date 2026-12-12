import { expect, it } from 'vitest';
import { countEnemyOccupants } from '../../src/battle/formation.js';
import { fallenOpening, fallenProfiles } from '../../src/battle/profiles/fallen.js';
import { enemyDefinition } from '../../src/battle/profiles/enemies.js';
import { cleanDebuffs } from '../../src/battle/profiles/allies/shared.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { projectSimulationPoints } from '../../src/battle/verification.js';
import stage from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import type { EnemyData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace } from '../../src/battle/types.js';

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
        element: 'quantum', elationDamage, hits: [{ targets: [fallen.id], flat: 1000, crit: false }] },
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

it('can steer a sprout to attack instead of healing when both skills have valid targets', () => {
  const [ally, ...enemies] = definition.entities;
  const battle = new BattleRuntime({ ...definition, enemySteering: true,
    entities: [{ ...ally!, initialAgRatio: 1, stats: { ...ally!.stats,
      spd: { mode: 'split', white: 100, convertible: 100, converted: 0 } } }, ...enemies],
    profiles: definition.profiles.map(profile => profile.id === ally!.profile ? { ...profile,
      skills: [{ id: 'wait', name: '等待', category: 'basic', plan: () => [] }] } : profile),
  });
  const tied = battle.advance();
  expect(tied.window?.kind).toBe('avTie');
  battle.submit(tied.window!.id, tied.queue.find(({ entity }) => entity === 'sprout:1')!.id);
  const choice = battle.advance();
  expect(choice.window).toMatchObject({ kind: 'enemy', actor: 'sprout:1', aiOptions: ['heal'] });
  expect(choice.window?.options.map(({ id }) => id)).toEqual(['heal', 'bite']);
  battle.submit(choice.window!.id, 'bite');
  const attacked = battle.advance();
  expect(attacked.status, attacked.diagnostic).toBe('waiting');
  expect(battle.history().some(({ context, label }) => context.actor === 'sprout:1' && label === '拔芽击仔')).toBe(true);
  const slow = attacked.modifiers.find(({ key, holder }) => key === 'sprout-slow' && holder === ally!.id);
  expect(slow).toMatchObject({ dispellable: false, lifetime: { turns: 3 } });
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
  let second = runtime.advance().window!;
  if (second.kind === 'avTie') {
    runtime.submit(second.id, second.options[0]!.id);
    second = runtime.advance().window!;
  }
  expect(second.actor).toBe('test');
  const before = runtime.inspectEntity(fallen.id);
  const healPoints = projectSimulationPoints(runtime).filter(({ anchor }) => anchor.boundary === 'heal' && anchor.target === fallen.id);
  expect(healPoints.length).toBeGreaterThan(0);
  for (const { metrics } of healPoints) {
    expect(metrics.find(({ metric }) => metric === 'healing')?.value).toBeCloseTo(fallen.hp * 0.02);
  }
  const shield = (inspected: typeof before) => inspected.resources.find(({ id }) => id === 'fallen-shield')!.value;
  expect(shield(before)).toBeCloseTo(fallen.hp * 0.65);

  runtime.submit(second.id, 'sweep');
  runtime.advance();
  const after = runtime.inspectEntity(fallen.id);
  const fixedDamage = fallen.hp * 0.02;
  expect(after.entity.hp).toBe(before.entity.hp);
  expect(shield(before) - shield(after)).toBeCloseTo(2 * fixedDamage);

  const points = projectSimulationPoints(runtime);
  const losses = points.filter(({ anchor }) => anchor.boundary === 'fixedDamage');
  expect(losses.map(({ anchor }) => anchor.actor)).toEqual(['sprout:1', 'sprout:2']);
  for (const { metrics } of losses) {
    expect(metrics.find(({ metric }) => metric === 'shieldAbsorbed')?.value).toBeCloseTo(fixedDamage);
  }
  const action = runtime.actionHistory().findLast(row => row.label === '双胚芽测试')!;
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
});
