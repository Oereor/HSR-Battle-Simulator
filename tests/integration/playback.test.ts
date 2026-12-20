import { describe, expect, it } from 'vitest';
import { actionDamageEntry } from '../../src/battle/presentation.js';
import { actualAttackTargets, aggregatePlaybackDamage, PlaybackProjection, projectPlaybackDamage, type PlaybackDamage } from '../../src/battle/playback.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { createScenarioDefinition } from '../../src/battle/scene.js';
import type { BattleCheckpoint, BattleDefinition, EntityDefinition, Fact, TraceEntry } from '../../src/battle/types.js';

const total = (effective: number) => ({ mode: 'total' as const, effective });
function scenario(): BattleRuntime {
  const entities: EntityDefinition[] = ['ally', 'enemy'].map((id, i) => ({
    id, name: id, profile: id, team: i ? 'enemy' : 'ally', slot: 1, level: 80,
    stats: { hp: total(10000), def: { mode: 'split', white: 100, convertible: 100, converted: 0 }, spd: total(100) },
  }));
  const definition: BattleDefinition = { id: 'projection', version: '1', entities, points: 3, pointLimit: 5,
    opening: [], profiles: entities.map(({ id }) => ({ id,
      skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }] })) };
  return new BattleRuntime(definition);
}
function fact(sequence: number, value: Partial<Fact>): TraceEntry {
  return { sequence, revision: sequence, av: 0, cause: 'test', context: {}, kind: 'event', label: value.kind!,
    detail: { id: 'fact:' + sequence, cause: 'test', revision: sequence, ...value } };
}

describe('playback projection boundaries', () => {
  it('does not request another full snapshot when no checkpoints were added', () => {
    let snapshots = 0;
    const runtime = { history: () => [], inspectionCheckpointsSince: () => [],
      snapshot: () => { snapshots++; return scenario().snapshot(); } } as unknown as BattleRuntime;
    const projection = new PlaybackProjection(1);
    expect(projection.collect(runtime)).toEqual([]);
    expect(projection.collect(runtime)).toEqual([]);
    expect(snapshots).toBe(0);
  });

  it('highlights actual skill, additional and elation hits without marking DoT, break or fixed damage as attack targets', () => {
    const damage: PlaybackDamage[] = ['skill', 'additional', 'elation', 'dot', 'break', 'super-break', 'unknown'].map((kind, index) => ({
      sequence: index, id: String(index), target: 'enemy', side: 'ally', amount: 1, creditedDamage: 1, kind,
      trueDamage: kind === 'additional', attack: 'attack:1',
    }));
    damage.push({ ...damage[0]!, id: 'no-attack', attack: undefined });
    expect(actualAttackTargets(damage).map(hit => hit.kind)).toEqual(['skill', 'additional', 'elation']);
    expect(damage).toHaveLength(8);
  });
  it('collects F-01 automatic actions in actual checkpoint order, with unique disjoint damage facts', () => {
    const runtime = new BattleRuntime(createScenarioDefinition('remembrance-black-echo-moc'), { seed: 1 });
    const projection = new PlaybackProjection(7);
    let largestBatch = 0;
    let sawPhase = false;
    for (let i = 0; i < 300; i++) {
      const snapshot = runtime.advance();
      const added = projection.collect(runtime);
      largestBatch = Math.max(largestBatch, added.filter(node => ['action', 'phase'].includes(node.checkpoint.boundary)).length);
      if (added.some(node => node.checkpoint.boundary === 'phase')) { sawPhase = true; break; }
      const input = snapshot.window;
      if (!input) break;
      const ultimate = runtime.ultimateOptions()[0];
      if (ultimate) runtime.queueUltimate(ultimate.actor, ultimate.skill, input.id);
      else {
        const order = ['continue', 'enhancedBasic', 'skill', 'basic', 'claymore', 'eater', 'nikadory'];
        runtime.submit(input.id, order.find(id => input.options.some(option => option.id === id)) ?? input.options[0]!.id);
      }
    }
    const nodes = projection.nodes();
    expect(largestBatch).toBeGreaterThanOrEqual(3);
    expect(sawPhase).toBe(true);
    const expected = runtime.inspectionCheckpoints().filter(point => nodes.some(node => node.checkpoint.id === point.id));
    expect(nodes.map(node => node.checkpoint)).toEqual(expected);
    const ids = nodes.flatMap(node => node.damage.map(hit => hit.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const [i, node] of nodes.entries()) {
      expect(node.session).toBe(7);
      expect(node.fromTrace).toBe(i ? nodes[i - 1]!.checkpoint.trace : 0);
      expect(node.damage.every(hit => hit.sequence > node.fromTrace && hit.sequence <= node.checkpoint.trace)).toBe(true);
      expect(node.actions.every(action => action.trace.every(sequence => sequence <= node.checkpoint.trace))).toBe(true);
      expect(Object.values(node.totals).reduce((sum, amount) => sum + amount, 0))
        .toBeCloseTo(node.damage.reduce((sum, hit) => sum + hit.amount, 0), 8);
    }
    const end = nodes.at(-1)!.checkpoint.trace;
    const expectedDamage = runtime.history().filter(entry => entry.sequence <= end)
      .reduce((sum, entry) => sum + (actionDamageEntry(entry)?.amount ?? 0), 0);
    expect(nodes.reduce((sum, node) => sum + Object.values(node.totals).reduce((a, b) => a + b, 0), 0)).toBeCloseTo(expectedDamage, 5);
    const before = runtime.exportReplay();
    for (const node of [...nodes].reverse()) runtime.checkpoint(node.checkpoint.id);
    expect(runtime.exportReplay()).toEqual(before);
    expect(projection.collect(runtime)).toEqual([]);
  }, 30000);

  it('does not enrich an earlier parent node with future child or resumed-parent facts', () => {
    const base = scenario();
    const snapshot = base.snapshot();
    const entries: TraceEntry[] = [
      fact(1, { kind: 'fixedDamage', actor: 'ally', target: 'enemy', amount: 10 }),
      { ...fact(2, { kind: 'actionCompleted' }), context: { action: 'parent', actor: 'ally' } },
      fact(3, { kind: 'fixedDamage', actor: 'ally', target: 'enemy', amount: 20 }),
      fact(4, { kind: 'fixedDamage', actor: 'ally', target: 'enemy', amount: 30 }),
    ];
    const checkpoints: BattleCheckpoint[] = [
      { id: 'child', action: 'insertedAction:82', trace: 2, boundary: 'action', snapshot },
      { id: 'parent', action: 'insertedAction:80', trace: 4, boundary: 'action', snapshot },
    ];
    let length = 2;
    const runtime = {
      history: (from: number) => entries.slice(from, length), snapshot: () => snapshot,
      inspectionCheckpoints: (after: number) => checkpoints.filter(point => point.trace <= length && point.trace > after),
    } as unknown as BattleRuntime;
    const projection = new PlaybackProjection(1);
    const first = projection.collect(runtime)[0]!;
    const captured = JSON.stringify(first);
    expect(first.damage.map(hit => hit.amount)).toEqual([10]);
    length = 4;
    const second = projection.collect(runtime)[0]!;
    expect(second.damage.map(hit => hit.amount)).toEqual([20, 30]);
    expect(projection.nodes().map(node => node.checkpoint.id)).toEqual(['child', 'parent']);
    expect(JSON.stringify(first)).toBe(captured);
  });

  it('accounts special fixed damage once and excludes healing, costs and noncredited HP changes', () => {
    const entries = [
      fact(1, { kind: 'fixedDamage', actor: 'ally', target: 'enemy', amount: 100 }),
      fact(2, { kind: 'hpChanged', actor: 'ally', target: 'enemy', amount: -100,
        hp: { kind: 'fixedDamage', before: 1000, after: 900, requested: -100 } }),
      fact(3, { kind: 'fixedDamage', actor: 'enemy', target: 'ally', amount: 20 }),
      fact(4, { kind: 'fixedDamage', actor: 'ally', target: 'enemy', amount: 50, excludeFromTotal: true }),
      fact(5, { kind: 'hpChanged', actor: 'ally', target: 'ally', amount: -10,
        hp: { kind: 'cost', before: 1000, after: 990, requested: -10 } }),
      fact(6, { kind: 'healed', actor: 'ally', target: 'ally', amount: 10 }),
      fact(7, { kind: 'hpChanged', actor: 'ally', target: 'enemy', amount: -5,
        hp: { kind: 'adjustment', before: 900, after: 895, requested: -5, includeInTotal: true } }),
    ];
    const damage = projectPlaybackDamage(entries, scenario().snapshot());
    expect(damage.map(hit => [hit.amount, hit.side])).toEqual([[100, 'ally'], [20, 'enemy'], [5, 'ally']]);
    expect(damage.every(hit => hit.element === undefined && !hit.trueDamage)).toBe(true);
  });

  it('uses captured source affiliation for departed actors and retains unknown element fallback', () => {
    const entries = [fact(1, { kind: 'fixedDamage', actor: 'departed-ally', sourceTeam: 'ally', target: 'enemy', amount: 10 })];
    expect(projectPlaybackDamage(entries, scenario().snapshot())[0]).toMatchObject({ side: 'ally', actor: 'departed-ally', amount: 10 });
  });

  it('aggregates only compatible damage, preserving original hit order for separate inspection', () => {
    const entries = [fact(1, { kind: 'fixedDamage', actor: 'ally', target: 'enemy', amount: 10 }),
      fact(2, { kind: 'fixedDamage', actor: 'enemy', target: 'ally', amount: 20 }),
      fact(3, { kind: 'fixedDamage', actor: 'ally', target: 'enemy', amount: 30 })];
    const damage = projectPlaybackDamage(entries, scenario().snapshot());
    expect(aggregatePlaybackDamage(damage).map(hit => hit.amount)).toEqual([40, 20]);
    expect(damage.map(hit => hit.sequence)).toEqual([1, 2, 3]);
  });
});
