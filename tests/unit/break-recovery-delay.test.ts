import { expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, Element, EntityDefinition, Fact, Step } from '../../src/battle/types.js';

const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const stats = { hp: white(50000), spd: white(100), def: white(1000) };

function strike(element: Element, toughness: number): Step {
  return { kind: 'attack', attack: {
    actor: 'source', category: 'skill', label: 'Test strike', element,
    hits: [{ targets: ['target'], toughness, flat: 0, crit: false }],
  } };
}

function scenario(element: Element, forced = false): BattleDefinition {
  const entities: EntityDefinition[] = [
    { id: 'source', profile: 'source', name: 'Source', stats, team: 'ally', level: 80, slot: 1, natural: false },
    { id: 'target', profile: 'target', name: 'Target', stats, team: 'enemy', level: 80, slot: 1,
      toughness: 30, weaknesses: [element], initialAgRatio: 0 },
  ];
  const opening: Step[] = [
    { kind: 'modifier', modifier: { id: 'delay', key: 'delay', name: 'Delay', source: 'source', holder: 'target' } },
    strike(element, 30),
  ];
  if (forced) opening.push({ kind: 'exitBreak', target: 'target' });
  return {
    id: 'break-recovery-delay', version: '1', entities, opening, points: 3, pointLimit: 5,
    profiles: [
      {
        id: 'source', skills: [],
        delayBreakRecovery(view, owner, target) {
          const mark = view.modifiers.find(({ key, holder, source }) =>
            key === 'delay' && holder === target && source === owner);
          if (!mark) return [];
          return [
            { kind: 'removeModifier', id: mark.id, reason: 'consumed' },
            strike(element, 10),
            { kind: 'advanceBatch', targets: [{ entity: target, ratio: -0.4 }] },
          ];
        },
        conversions: () => [{
          id: 'conversion', actor: 'source', element, multiplier: 1, scope: 'attack',
          acceptsPreBreak: false, coefficient: 'settlement',
        }],
      },
      { id: 'target', skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }] },
    ],
  };
}

function events(battle: BattleRuntime) {
  return battle.history().filter(entry => entry.kind === 'event')
    .map(entry => ({ av: entry.av, fact: entry.detail as Fact }));
}

it('preserves broken toughness for the reaction and charges only the specified delay', () => {
  const definition = scenario('fire');
  const battle = new BattleRuntime(definition);
  const snapshot = battle.advance();
  expect(snapshot.window?.actor, snapshot.diagnostic).toBe('target');
  const history = events(battle);
  expect(history.filter(e => e.fact.kind === 'turnStarted').map(e => e.av)).toEqual([25, 65]);
  expect(history.filter(e => e.fact.kind === 'toughnessRecoveryDelayed')).toMatchObject([
    { av: 25, fact: { actor: 'source', target: 'target' } },
  ]);
  expect(history.filter(e => e.fact.kind === 'actionSkipped')).toMatchObject([{ av: 25 }]);
  expect(history.filter(e => e.fact.kind === 'toughnessChanged' && e.fact.reason === 'recovered')).toMatchObject([
    { av: 65, fact: { amount: 30 } },
  ]);
  expect(battle.history().filter(e => e.kind === 'damage' && (e.detail as { kind: string }).kind === 'super-break'))
    .toMatchObject([{ av: 25, detail: { target: 'target', result: { eligibleToughnessReduction: 10 } } }]);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(battle.history());
});

it('resolves freeze before checking for a break recovery delay', () => {
  const battle = new BattleRuntime(scenario('ice'));
  const snapshot = battle.advance();
  expect(snapshot.window?.actor, snapshot.diagnostic).toBe('target');
  const history = events(battle);
  expect(history.filter(e => e.fact.kind === 'actionSkipped')).toMatchObject([
    { av: 25, fact: { reason: '冻结' } },
    { av: 75, fact: { reason: '击破恢复延后' } },
  ]);
  expect(history.filter(e => e.fact.kind === 'toughnessRecoveryDelayed')).toMatchObject([{ av: 75 }]);
  expect(history.filter(e => e.fact.kind === 'toughnessChanged' && e.fact.reason === 'recovered'))
    .toMatchObject([{ av: 115 }]);
});

it('allows explicit break recovery without consuming a natural recovery delay', () => {
  const battle = new BattleRuntime(scenario('fire', true));
  const snapshot = battle.advance();
  expect(snapshot.window?.actor, snapshot.diagnostic).toBe('target');
  const history = events(battle);
  expect(history.some(e => e.fact.kind === 'toughnessRecoveryDelayed')).toBe(false);
  expect(history.filter(e => e.fact.kind === 'toughnessChanged' && e.fact.reason === 'recovered'))
    .toMatchObject([{ av: 0 }]);
  expect(battle.snapshot().modifiers.some(modifier => modifier.id === 'delay')).toBe(true);
});
