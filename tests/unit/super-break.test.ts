import { expect, it } from 'vitest';
import { defeatEnergy } from '../../src/battle/scene.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, Conversion, EntityDefinition, Fact, ProfileBehavior, Step } from '../../src/battle/types.js';

const source = 'renamed';
const white = (value: number) => ({ mode: 'split' as const, convertible: value, converted: 0, white: value });
const convert = (id: string, change: Partial<Conversion> = {}): Conversion => ({
  id, actor: source, element: 'fire', multiplier: 1, scope: 'attack', acceptsPreBreak: true,
  coefficient: 'settlement', ...change,
});
function run(hits: number[], options: {
  max?: number; efficiency?: number; permission?: boolean; locked?: boolean; fixed?: number; extra?: number;
  targets?: string[]; weak?: boolean; bypass?: number; conversions?: Conversion[]; hp?: number;
  behavior?: ProfileBehavior; deferred?: boolean; firstBypass?: number;
} = {}) {
  const targets = options.targets ?? ['x'];
  const entities = [source, 'provider', ...targets].map((id, i): EntityDefinition => ({
    id, profile: id, name: id, slot: i + 1, level: 80, team: i < 2 ? 'ally' : 'enemy',
    stats: { sp_rate: { mode: 'total', effective: i === 0 ? 0.2 : 0 },
      hp: white(i < 2 ? 500000 : options.hp ?? 500000), spd: white(150 - i * 10), def: white(1000),
      break_efficiency: { mode: 'total', effective: options.efficiency ?? 0 } },
    ...(i < 2 ? { energyMax: 100, initialEnergy: 0 } : { toughness: options.max ?? 25, weaknesses: options.weak === false ? [] : ['fire'],
      toughnessLocked: !!options.locked }),
  }));
  const effects: Step[] = [];
  for (const entity of targets) {
    if (options.permission) effects.push({ kind: 'modifier', modifier: {
      id: 'zone/' + entity, name: 'zone', key: 'zone', holder: entity, source: 'provider', allowPreBreak: true,
    } });
    if (options.extra) effects.push({ kind: 'extraToughness', entity, layer: {
      maximum: options.extra, remaining: options.extra, source: 'provider', onBreak: 'standard', recovery: 'restore', overflow: 'carry',
    } });
  }
  effects.push({ kind: 'attack', attack: { actor: source, element: 'fire', category: 'basic', label: 'a',
    deferDefeat: !!options.deferred, hits: hits.map((toughness, index) => ({
      targets, toughness, flat: 0, crit: false, ignoreWeakness: (index === 0 ? options.firstBypass : undefined) ?? options.bypass ?? 0,
    })) } });
  const support: ProfileBehavior = {
    conversions: () => options.conversions ?? [convert('one')],
    closingReductions: () => options.fixed ? targets.map(target => ({
      target, source, element: 'fire', amount: options.fixed!, fixed: true,
    })) : [],
    ...options.behavior,
  };
  const definition = { fieldListeners: [defeatEnergy], id: 'sb', version: '1', entities, opening: effects, points: 3, pointLimit: 5,
    profiles: entities.map(({ id }) => ({ id, skills: [{ id: 'wait', name: 'Wait', category: 'basic' as const, plan: () => [] }],
      ...(id === 'provider' ? support : {}) })) };
  const battle = new BattleRuntime(definition);
  const state = battle.advance();
  expect(state.status, JSON.stringify(state.diagnostic)).not.toBe('blocked');
  const history = battle.history();
  const damage = history.filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
  const converted = damage.filter(d => d.kind === 'super-break');
  const events = history.filter(e => e.kind === 'event').map(e => e.detail as Fact);
  const ledger = events.find(e => e.kind === 'attackEnded')!.toughnessRecords!;
  return { battle, definition, damage, converted, events, ledger };
}

it('excludes the entire triggering hit, including overkill', () => {
  expect(run([25]).converted).toHaveLength(0);
  expect(run([35]).converted).toHaveLength(0);
  const { converted, ledger, events } = run([10, 20, 30]);
  expect(ledger.map(r => [r.applied, r.overflow, r.brokenBefore])).toEqual([[10, 0, false], [15, 5, false], [0, 30, true]]);
  expect(converted).toHaveLength(1);
  expect(converted[0]).toMatchObject({ provider: 'provider', actor: source, result: { eligibleToughnessReduction: 30, damage: 3767.5535 / 2 } });
  expect(events.filter(e => e.kind === 'toughnessBroken')).toHaveLength(1);
});
it('extends independent sources without inventing one, respecting locks and opt-outs', () => {
  const conversions = [convert('a'), convert('b', { multiplier: 0.6 }), convert('c', { acceptsPreBreak: false })];
  expect(run([60], { locked: true, conversions }).converted).toHaveLength(0);
  expect(run([10], { permission: true, conversions: [] }).converted).toHaveLength(0);
  const { converted, events, ledger } = run([60], { locked: true, permission: true, conversions });
  expect(ledger[0]).toMatchObject({ applied: 0, potential: 60, locked: true });
  expect(events.some(e => e.kind === 'toughnessBroken')).toBe(false);
  expect(converted.map(d => d.conversion)).toEqual(['a', 'b']);
  expect(new Set(converted.map(d => d.id)).size).toBe(2);
  expect(converted[0]!.result.damage).toBeCloseTo(3767.5535 * 0.9, 8);
  expect(run([60], { locked: true, permission: true, weak: false }).converted).toHaveLength(0);
  expect(run([60], { locked: true, permission: true, weak: false, bypass: 0.5 }).converted[0]!.result.eligibleToughnessReduction).toBe(30);
});
it('settles post-attack fixed reduction before independent conversions and attack end', () => {
  const { ledger, converted, events } = run([30], { max: 45, efficiency: 0.5, fixed: 20, permission: true });
  expect(ledger.map(r => [r.fixed, r.potential])).toEqual([[false, 45], [true, 20]]);
  expect(converted[0]!.result.eligibleToughnessReduction).toBe(65);
  expect(converted[0]!.result.mitigation.toughnessMultiplier).toBe(1);
  expect(ledger.every(r => r.attack === converted[0]!.attack)).toBe(true);
  expect(events.findIndex(e => e.damageId === converted[0]!.id)).toBeLessThan(events.findIndex(e => e.kind === 'attackEnded'));
  expect(run([30], { max: 45, efficiency: 0.5, fixed: 20 }).converted[0]!.result.eligibleToughnessReduction).toBe(20);
  expect(run([30], { max: 50, efficiency: 0.5, fixed: 20 }).converted).toHaveLength(0);
});
it('非弱点攻击只在真实击破后全额削减虚拟韧性并转化超击破', () => {
  expect(run([30], { weak: false, permission: true }).converted).toHaveLength(0);
  const { ledger, converted } = run([25, 10, 15, 20], { weak: false, firstBypass: 1, extra: 25 });
  expect(ledger.map(r => [r.matched, r.brokenBefore, r.extraApplied])).toEqual([
    [false, false, 0], [false, true, 10], [false, true, 15], [false, true, 0],
  ]);
  expect(converted[0]!.result.eligibleToughnessReduction).toBe(45);
});
it('carries overflow to the extra bar, keeps the real break, and emits a separate second break', () => {
  const { ledger, converted, events, damage } = run([30, 10, 20], { extra: 15 });
  expect(ledger.map(r => r.extraApplied)).toEqual([5, 10, 0]);
  expect(events.filter(e => e.kind === 'toughnessBroken').map(e => e.breakLayer)).toEqual(['normal', 'extra']);
  expect(damage.filter(d => d.kind === 'break').map(d => d.result.mitigation.toughnessMultiplier)).toEqual([0.9, 1]);
  expect(converted[0]!.result.eligibleToughnessReduction).toBe(30);
});
it('keeps independent hit, target, attack and runtime scopes and replays deterministically', () => {
  const { converted, battle, definition } = run([25, 30, 40], { targets: ['x', 'y'],
    conversions: [convert('per-hit', { scope: 'hit' }), convert('whole')] });
  expect(converted.map(d => [d.target, d.result.eligibleToughnessReduction])).toEqual([
    ['x', 30], ['y', 30], ['x', 40], ['y', 40], ['x', 70], ['y', 70],
  ]);
  const prior = battle.history();
  run([25, 30]);
  expect(battle.history()).toEqual(prior);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(prior);
});
it('preserves the before-hit comparison model for boundary diagnostics', () => {
  const { converted } = run([25, 30], { permission: true, conversions: [convert('split', { coefficient: 'before' })] });
  expect(converted.map(d => d.result.mitigation.toughnessMultiplier)).toEqual([0.9, 1]);
});
it.each([false, true])('commits lethal conversion once and skips remaining sources, deferred=%s', deferred => {
  const { converted, events } = run([20], { hp: 100, permission: true, conversions: [convert('first'), convert('second')], deferred });
  expect(converted).toHaveLength(1);
  expect(events.filter(e => e.kind === 'entityDied')).toMatchObject([{ actor: source, target: 'x' }]);
  expect(events.filter(e => e.kind === 'energyChanged')).toMatchObject([{ target: source, amount: 12 }]);
});
