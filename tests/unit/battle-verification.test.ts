import { describe, expect, it } from 'vitest';
import { verificationExitCode } from '../../src/cli/verification-exit.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createWaveOneDefinition } from '../../src/battle/scene.js';
import { compareObservations, projectSimulationPoints } from '../../src/battle/verification.js';
import type { GameObservation, SimulationPoint } from '../../src/battle/verification.js';

const opening: SimulationPoint = {
  anchor: { wave: 1, boundary: 'openingComplete' },
  trace: 10, revision: 3, checkpoint: 'checkpoint:opening',
  metrics: [
    { metric: 'skillPoints', value: 6 },
    { metric: 'hp', entity: 'archer', value: 3563.96 },
    { metric: 'toughness', entity: 'griffin', value: 240 },
    { metric: 'hpRatio', entity: 'griffin', value: 0.821 },
    { metric: 'actionOrder', value: ['sparkle', 'griffin', 'hyacine', 'archer'] },
  ],
  presentEntities: ['archer', 'sparkle', 'hyacine', 'griffin'],
};

function observation(id: string, pts: number, observations: GameObservation['observations'],
  anchor: GameObservation['anchor'] = opening.anchor): GameObservation {
  return { id, evidence: { video: 'v', pts }, anchor, observations };
}

describe('video observation comparison', () => {
  it('applies one displayed unit only when explicitly enabled, after truncation', () => {
    const point = { ...opening, metrics: [{ metric: 'hitDamage', value: 101.9 }] };
    const check = (value: number, allow: boolean) => compareObservations([observation('damage', 1, [{
      metric: 'hitDamage', comparison: { kind: 'display', format: 'integerTruncated', value,
        ...(allow ? { integerTolerance: 1 as const } : {}) },
    }])], [point]).counts.matched;
    expect([check(100, false), check(100, true), check(102, true), check(99, true)]).toEqual([0, 1, 1, 0]);
  });

  it('applies the observation’s display, range, order and presence semantics', () => {
    const fixture = observation('opening', 1000, [
      { metric: 'skillPoints', comparison: { kind: 'exact', value: 6 } },
      { metric: 'hp', entity: 'archer', comparison: { kind: 'display', value: 3563, format: 'integerTruncated' } },
      { metric: 'toughness', entity: 'griffin', comparison: { kind: 'display', value: 80, format: 'toughnessDisplayed' } },
      { metric: 'hpRatio', entity: 'griffin', comparison: { kind: 'range', min: 0.82, max: 0.83 } },
      { metric: 'actionOrder', comparison: { kind: 'sequence', value: ['sparkle', 'griffin', 'hyacine', 'archer'] } },
      { metric: 'actionOrder', comparison: { kind: 'partialOrder', value: ['griffin', 'archer'] } },
      { metric: 'present', entity: 'griffin', comparison: { kind: 'presence', value: true } },
      { metric: 'present', entity: 'eagle-2', comparison: { kind: 'presence', value: false } },
    ]);
    const report = compareObservations([fixture], [opening]);
    expect(report.counts.matched).toBe(8);
    expect(report.firstDivergence).toBeUndefined();
    expect(report.results[0]).toMatchObject({ trace: 10, revision: 3, checkpoint: 'checkpoint:opening' });
  });

  it('reports unknown, unavailable and ambiguous evidence separately from a confirmed divergence', () => {
    const fixtures = [
      observation('unclear', 1, [{ metric: 'energy', comparison: { kind: 'unknown', reason: '遮挡' } }]),
      observation('unprojected', 2, [{ metric: 'unknown', comparison: { kind: 'exact', value: 3 } }]),
      observation('ambiguous', 3, [{ metric: 'hitDamage', comparison: { kind: 'exact', value: 100 } }], { wave: 1, boundary: 'hit' }),
      observation('diverges', 5, [{ metric: 'skillPoints', comparison: { kind: 'exact', value: 4 } }]),
    ];
    const hit = { ...opening, anchor: { wave: 1, boundary: 'hit' } } satisfies SimulationPoint;
    const report = compareObservations(fixtures, [opening, hit, { ...hit, trace: 11 }]);
    expect(report.results.map(({ outcome }) => outcome)).toEqual([
      'insufficientEvidence', 'unsupportedMetric', 'unaligned', 'mismatched',
    ]);
    expect(report.firstDivergence).toMatchObject({ id: 'diverges', actual: 6, trace: 10 });
  });

  it('rejects the mutually exclusive griffin and unicorn HP readings in either order', () => {
    const branch = (target: string) => {
      const enemies = ['griffin', 'unicorn'];
      const ids = ['ally', ...enemies];
      const battle = new BattleRuntime({
        id: 'observation-branches', version: 'test', points: 0, pointLimit: 5,
        entities: ids.map((id, slot) => ({
          id, slot, profile: id, name: id, level: 80, team: id === 'ally' ? 'ally' : 'enemy', natural: false,
          stats: { hp: { mode: 'total', effective: 1_000 } },
        })),
        profiles: ids.map(id => ({ id, skills: [] })),
        opening: [{ kind: 'choose', input: 'random', label: '测试减伤目标',
          options: () => enemies.map(id => ({ id, label: id })),
          select: id => [{ kind: 'loseHp', source: 'ally', target: id, amount: 100 }],
        }],
      }, { mode: 'observed' });
      battle.submit(battle.advance().window!.id, target);
      battle.advance();
      return projectSimulationPoints(battle);
    };
    const primary = branch('griffin');
    const alternative = branch('unicorn');
    const hp = (entity: string, value: number) => ({
      metric: 'hp', entity, comparison: { kind: 'display', format: 'integerTruncated', value },
    } as const);
    const readings = [hp('unicorn', 900), hp('griffin', 900)];
    for (const metrics of [readings, readings.toReversed()]) {
      const facts = observation('impossible', 1, metrics);
      for (const path of [primary, alternative]) expect(compareObservations([facts], path).counts.mismatched).toBe(1);
      expect(compareObservations([facts], primary, [alternative])).toMatchObject({
        counts: { mismatched: 1 }, joint: 'incompatible', witnesses: [],
      });
      expect(compareObservations([facts], primary, [alternative], { searchIncomplete: true }).joint).toBe('incomplete');
    }
  });

  it('keeps incomplete evidence distinct from a witness or a contradiction', () => {
    const facts = observation('partial', 1, [
      { metric: 'skillPoints', comparison: { kind: 'exact', value: 5 } },
      { metric: 'energy', comparison: { kind: 'unknown', reason: '遮挡' } },
    ]);
    expect(compareObservations([{ ...facts, observations: facts.observations.slice(1) }], [opening]))
      .toMatchObject({ joint: 'unresolved', witnesses: [] });
    const partial = { ...opening, metrics: [] };
    expect(compareObservations([facts], [opening], [[partial]]).joint).toBe('unresolved');
    const complete = { ...opening, metrics: [{ metric: 'skillPoints', value: 5 }] };
    expect(compareObservations([facts], [opening], [[partial], [complete]])).toMatchObject({
      joint: 'alternative', witnesses: [2], counts: { insufficientEvidence: 1 },
    });
  });

  it('rejects mutually contradicted partial projections even with no direct mismatch', () => {
    const metrics = ['x', 'y'].map(metric => ({ metric, comparison: { kind: 'exact', value: 1 } } as const));
    const path = (metric: string) => [{ ...opening, metrics: [{ metric, value: 0 }] }];
    for (const order of [metrics, metrics.toReversed()]) {
      const facts = [observation('partial', 1, order)];
      const report = compareObservations(facts, path('x'), [path('y')]);
      expect(report.counts.mismatched).toBe(0);
      expect(report.joint).toBe('incompatible');
      expect(verificationExitCode(report)).toBe(1);
      expect(verificationExitCode(compareObservations(facts, path('x'), [path('y')], { searchIncomplete: true }))).toBe(2);
    }
  });

  it('requires a common surviving random branch across the observed prefix', () => {
    const facts = observation('joint', 1, [
      { metric: 'read1', comparison: { kind: 'exact', value: 1 } },
      { metric: 'read2', comparison: { kind: 'exact', value: 1 } },
    ]);
    const point = (x: number, y: number): SimulationPoint => ({
      ...opening, metrics: [{ metric: 'read1', value: x }, { metric: 'read2', value: y }],
    });
    const report = compareObservations([facts], [point(0, 0)], [[point(1, 0)], [point(0, 1)]]);
    expect(report.results.map(({ outcome }) => outcome)).toEqual(['compatibleRandomBranch', 'mismatched']);
    expect(report.firstDivergence?.metric).toBe('read2');
    expect(compareObservations([facts], [point(1, 0)], [[point(1, 1)]])).toMatchObject({
      joint: 'alternative', witnesses: [1],
    });
  });

  it('only reports compatibility beyond the primary trace if a legal branch reaches and matches the anchor', () => {
    const phaseStart: SimulationPoint = {
      anchor: { wave: 2, phase: 2, boundary: 'phaseStarted' },
      trace: 80, revision: 44, metrics: [{ metric: 'hp', entity: 'boss', value: 2000 }],
    };
    const fixture = observation('phase', 1000, [
      { metric: 'hp', entity: 'boss', comparison: { kind: 'exact', value: 2000 } },
    ], phaseStart.anchor);
    expect(compareObservations([fixture], [opening], [[opening]]).counts.unaligned).toBe(1);
    expect(compareObservations([fixture], [opening], [[opening, phaseStart]]).results[0]).toMatchObject({
      outcome: 'compatibleRandomBranch', trace: 80, revision: 44, actual: 2000,
    });
    const different = { ...phaseStart, metrics: [{ metric: 'hp', entity: 'boss', value: 1990 }] };
    expect(compareObservations([fixture], [opening], [[opening, different]]).joint).toBe('unresolved');
    expect(compareObservations([fixture], [opening], [[opening, different]], { primaryIsPrefix: true }).firstDivergence).toMatchObject({
      outcome: 'mismatched', trace: 80, actual: 1990,
    });
    expect(compareObservations([fixture], [opening], [[opening, different], [opening]]).counts.unaligned).toBe(1);
    expect(compareObservations([fixture], [opening], [[opening, phaseStart]], {
      alternativeInterruptionPts: [900],
    }).counts.unaligned).toBe(1);
  });

  it('preserves local random compatibility after reporting a shared-prefix difference', () => {
    const later: SimulationPoint = { ...opening, anchor: { wave: 1, boundary: 'actionCompleted' }, trace: 20,
      metrics: [{ metric: 'actionDamage', value: 20 }] };
    const facts = [
      observation('earlier', 1, [{ metric: 'skillPoints', comparison: { kind: 'exact', value: 7 } }]),
      observation('later', 2, [{ metric: 'actionDamage', comparison: { kind: 'exact', value: 20 } }], later.anchor),
    ];
    const report = compareObservations(facts, [opening], [[opening, later]], { sharedPrefixThrough: 10 });
    expect(report.results.map(({ outcome }) => outcome)).toEqual(['mismatched', 'localRandomMatch']);
    expect(report.firstDivergence?.id).toBe('earlier');
  });

  it('counts each Ica request kind separately when heals and attack turns are interleaved', () => {
    const point = (trace: number, requestKind: 'ability' | 'extra', value: number): SimulationPoint => ({
      anchor: { wave: 1, boundary: 'actionCompleted', actor: 'ica:1', requestKind },
      trace, revision: trace, metrics: [{ metric: 'actionDamage', value }],
    });
    const fixtures = [
      observation('first-attack', 6381072, [
        { metric: 'actionDamage', comparison: { kind: 'display', value: 129094, format: 'integerTruncated' } },
      ], { wave: 1, boundary: 'actionCompleted', actor: 'ica:1', requestKind: 'extra', occurrence: 1 }),
      observation('second-attack', 7830102, [
        { metric: 'actionDamage', comparison: { kind: 'display', value: 103771, format: 'integerTruncated' } },
      ], { wave: 1, boundary: 'actionCompleted', actor: 'ica:1', requestKind: 'extra', occurrence: 2 }),
    ];
    const report = compareObservations(fixtures, [
      point(861, 'ability', 0), point(969, 'extra', 129093.247812), point(1234, 'ability', 0), point(1306, 'extra', 103771.182349),
    ]);
    expect(report.results.map(({ outcome, trace }) => ({ outcome, trace }))).toEqual([
      { outcome: 'mismatched', trace: 969 }, { outcome: 'matched', trace: 1306 },
    ]);
  });

  it('projects independently computed values for the observed Archer opening and first enemy hit', () => {
    const battle = new BattleRuntime(createWaveOneDefinition(), { mode: 'observed' });
    for (const selected of ['402301001', 'hyacine', '402301002']) {
      const { window, diagnostic } = battle.advance();
      expect(window, diagnostic).toBeDefined();
      battle.submit(window!.id, selected);
    }
    battle.advance();
    const fixtures = [
      observation('initial', 1395160, [
        { metric: 'hp', entity: 'archer', comparison: { kind: 'display', value: 3563, format: 'integerTruncated' } },
        { metric: 'skillPoints', comparison: { kind: 'exact', value: 6 } },
      ]),
      observation('griffin-first-hit', 1575167, [
        { metric: 'hitDamage', entity: 'hyacine', comparison: { kind: 'display', value: 840, format: 'integerTruncated' } },
      ], { wave: 1, boundary: 'hit', actor: 'griffin', target: 'hyacine', skill: '402301001', occurrence: 1 }),
      observation('griffin-turn-end', 1800078, [
        { metric: 'hp', entity: 'hyacine', comparison: { kind: 'display', value: 4403, format: 'integerTruncated' } },
      ], { wave: 1, boundary: 'turnEnded', actor: 'griffin', occurrence: 1 }),
    ];
    expect(compareObservations(fixtures, projectSimulationPoints(battle)).counts.matched).toBe(4);
  });
});
