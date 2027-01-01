import { expect, it } from 'vitest';
import { BattleState, consumeModifierTurn } from '../../src/battle/state.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { resolveBreak } from '../../src/battle/break.js';
import { resolveHit } from '../../src/battle/hit.js';
import { effectiveShield, isShieldGrant } from '../../src/battle/shield.js';
import { projectSimulationPoints } from '../../src/battle/verification.js';
import type { BattleDefinition, Effect, EntityDefinition, Modifier } from '../../src/battle/types.js';

function setup() {
  const entities: EntityDefinition[] = ['holder', 'friend', 'enemy'].map((id, index) => ({
    id, name: id, profile: id, team: id === 'enemy' ? 'enemy' : 'ally', slot: index + 1, level: 80,
    stats: { hp: { mode: 'total', effective: 1000 }, spd: { mode: 'total', effective: 100 },
      def: { mode: 'total', white: 100, effective: 100 } },
  }));
  return new BattleState({
    id: 'shield-stacking', version: '1', profiles: [], opening: [], points: 3, pointLimit: 5, entities,
  });
}

function shield(id: string, hpShield: number, shieldStackCap?: number, source = 'holder'): Extract<Effect, { kind: 'modifier' }> {
  return {
    kind: 'modifier',
    modifier: { id, key: 'barrier', name: 'Barrier', holder: 'holder', source, hpShield,
      lifetime: { entity: 'holder', turns: 3 } },
    ...(shieldStackCap === undefined ? {} : { shieldStackCap }),
  };
}

function damage(amount: number): Effect {
  return { kind: 'fixedDamage', source: 'enemy', target: 'holder', amount };
}

it('stacks promptly against the remaining shield, refreshes its lifetime, and caps the resulting amount', () => {
  const state = setup();
  state.effects('test', [shield('main', 70, 120), damage(25)]);
  state.commit('turn', (draft, publish) => consumeModifierTurn(draft, draft.modifiers.get('main')!, publish));
  expect(state.view().modifiers).toMatchObject([{ hpShield: 45, lifetime: { turns: 2 } }]);

  const events = state.effects('test', [shield('main', 100, 120), shield('main', 5, 80)]);
  expect(events).toMatchObject([
    { kind: 'modifierChanged', modifier: { hpShield: 120, lifetime: { turns: 3 } } },
    { kind: 'modifierChanged', modifier: { hpShield: 80, lifetime: { turns: 3 } } },
  ]);
  expect(state.view().modifiers).toMatchObject([{ id: 'main', hpShield: 80 }]);
});

it('keeps different sources separate and uses a new shield identity after depletion', () => {
  const state = setup();
  state.effects('test', [shield('main', 45, 70), shield('second', 80, 100, 'friend'), shield('main', 60, 70)]);
  const events = state.effects('test', [damage(105), shield('replacement', 55, 70)]);
  expect(events.filter(e => e.kind === 'modifierRemoved')).toMatchObject([
    { reason: 'shieldDepleted', amount: -70, modifier: { id: 'main' } },
    { reason: 'shieldDepleted', amount: -80, modifier: { id: 'second' } },
  ]);
  expect(events.find(e => e.kind === 'fixedDamage')).toMatchObject({ amount: 105, hp: { absorbed: 80, after: 975 } });
  expect(events.find(e => e.kind === 'hpChanged')).toMatchObject({ amount: -25, hp: { absorbed: 80 } });
  expect(state.view().modifiers).toMatchObject([
    { id: 'replacement', hpShield: 55, source: 'holder' },
  ]);
  expect(state.view().entities.find(e => e.definition.id === 'holder')?.hp).toBe(975);
  expect(() => state.effects('test', [shield('replacement', 20, 70, 'friend')]))
    .toThrow('Inconsistent modifier identity');
});

it.each([
  [600, 400, 200, 0], [800, 200, 0, 0], [900, 100, 0, 0], [1000, 0, 0, 0], [1200, 0, 0, 200],
] as const)('applies %i once to each shield, regardless of creation order', (hit, big, small, loss) => {
  const pair = [shield('big', 1000), shield('small', 800, undefined, 'friend')];
  const results = [pair, pair.toReversed()].map(order => {
    const state = setup();
    state.effects('apply', order);
    expect(effectiveShield(state.current().modifiers.values(), 'holder')).toBe(1000);
    expect(effectiveShield(state.view().modifiers, 'friend')).toBe(0);
    const events = state.effects('hit', [damage(hit)]);
    expect(events.find(e => e.kind === 'fixedDamage')).toMatchObject({
      amount: hit, hp: { before: 1000, after: 1000 - loss, absorbed: hit - loss },
    });
    expect(events.filter(e => e.kind === 'hpChanged')).toHaveLength(loss ? 1 : 0);
    const current = state.current().modifiers;
    expect(current.get('big')?.hpShield ?? 0).toBe(big);
    expect(current.get('small')?.hpShield ?? 0).toBe(small);
    expect(current.size).toBe(Number(big > 0) + Number(small > 0));
    expect(Object.fromEntries(events.filter(e => e.modifier).map(e => [e.modifier!.id, e.amount])))
      .toEqual({ big: big - 1000, small: small - 800 });
    return events;
  });
  expect(results[0]).toEqual(results[1]);
});

it('preserves the bypass for HP costs and never treats wear or expiry as a shield grant', () => {
  const state = setup();
  const cost = { kind: 'loseHp', source: 'friend', target: 'holder', amount: 30 } as const;
  const applied = state.effects('apply', [shield('a', 80), shield('b', 100, undefined, 'friend'), shield('a', 70)]);
  expect(applied.filter(isShieldGrant)).toHaveLength(3);
  state.effects('cost', [cost]);
  expect(state.view().modifiers.map(m => m.hpShield)).toEqual([70, 100]);
  const wear = state.effects('cost', [{ ...cost, consumeShield: true }]);
  expect(wear.filter(isShieldGrant)).toHaveLength(0);
  expect(state.view().modifiers.map(m => m.hpShield)).toEqual([40, 70]);
  expect(state.current().entities.get('holder')?.hp).toBe(970);
  const elapsed = state.commit('turn', (draft, publish) => {
    for (let i = 0; i < 3; i++) consumeModifierTurn(draft, draft.modifiers.get('b')!, publish);
  });
  expect(elapsed.filter(isShieldGrant)).toHaveLength(0);
  expect(elapsed.at(-1)).toMatchObject({ kind: 'modifierRemoved', reason: 'expired' });
  expect(effectiveShield(state.view().modifiers, 'holder')).toBe(40);
});

it('refreshes a capped shield between hits while the independent balance keeps falling', () => {
  const state = setup();
  const events = state.effects('chain', [
    shield('a', 100, 100), shield('b', 80, undefined, 'friend'), damage(60),
    shield('b', 75, 90, 'friend'), damage(50), damage(60),
  ]);
  expect(events.filter(e => e.kind === 'fixedDamage').map(e => e.hp?.absorbed)).toEqual([60, 50, 40]);
  expect(state.current().entities.get('holder')?.hp).toBe(980);
  expect(state.view().modifiers).toHaveLength(0);
});

it('does not publish a rounding artifact as HP loss on a fully absorbed hit', () => {
  const state = setup();
  const hit = 2 ** 63;
  const events = state.effects('large', [shield('large', hit), damage(hit)]);
  expect(events.some(e => e.kind === 'hpChanged')).toBe(false);
  expect(state.current().entities.get('holder')?.hp).toBe(1000);
});

it('reports actual protection after a separate damage buffer removes its own shield', () => {
  const state = setup();
  state.effects('apply', [shield('buffer', 100), shield('independent', 40, undefined, 'friend')]);
  const hit = { targets: ['holder'], flat: 90, baseDamageOnly: true, crit: false };
  const { detail } = resolveHit(state, new Map([['holder', {
    id: 'holder', skills: [], hit: () => ({ damageBuffer: {
      fraction: 1, capacity: 20, spend: () => ({ kind: 'removeModifier', id: 'buffer', reason: 'spent' }),
    } }),
  }]]), { actor: 'enemy', category: 'basic', label: 'hit', element: 'physical', hits: [hit] },
  hit, 'holder', 'attack', 1, false, 'damage');
  expect(detail).toMatchObject({ absorbedDamage: 20, creditedDamage: 70, shieldAbsorbed: 40, hpAfter: 970 });
});

it('traces the strongest shield only for break damage', () => {
  const state = setup();
  state.effects('apply', [shield('a', 50), shield('b', 60, undefined, 'friend')]);
  const hit = resolveBreak(state, new Map(), {
    actor: 'enemy', target: 'holder', element: 'fire', attack: 'attack', hit: 1, cause: 'break',
    attackerLevel: 80, maxToughness: 30, breakEffect: 0,
  }, 'break');
  expect(hit?.detail.shieldAbsorbed).toBe(60);
});

it.each([50, 120])('resolves a shield child of %i before cleanup and never restores a removed instance', amount => {
  const state = setup();
  const child = { ...shield('child', amount).modifier, parent: 'anchor' };
  state.effects('apply', [shield('anchor', 50), { kind: 'modifier', modifier: child }]);
  const events = state.effects('damage', [damage(80)]);
  expect(events.filter(e => e.kind === 'modifierRemoved')).toMatchObject([
    { reason: 'shieldDepleted', modifier: { id: 'anchor' } },
    { reason: amount <= 80 ? 'shieldDepleted' : 'parentRemoved', modifier: { id: 'child' } },
  ]);
  expect(events.find(e => e.kind === 'fixedDamage')?.hp?.absorbed).toBe(Math.min(80, amount));
  expect(events.some(e => e.kind === 'modifierChanged')).toBe(false);
  expect(state.view().modifiers).toHaveLength(0);
});

it('settles consecutive hits, dispatches each depletion once and replays the resulting inspection', () => {
  const watch = (id: string, value: number): Modifier => ({
    ...shield(id, value).modifier,
    onRemove(event, view) {
      if (event.reason !== 'shieldDepleted') return [];
      return [
        { kind: 'counter', entity: 'holder', key: 'removed', amount: 1 },
        { kind: 'counter', entity: 'holder', key: 'seen', amount: effectiveShield(view.modifiers, 'holder') },
      ];
    },
  });
  const entities = setup().view().entities.map(e => ({
    ...e.definition, natural: e.definition.id === 'holder',
  }));
  const scene: BattleDefinition = {
    id: 'shield-hits', version: '1', points: 3, pointLimit: 5, entities,
    opening: [{ kind: 'modifier', modifier: watch('big', 100) }, { kind: 'modifier', modifier: watch('small', 80) }],
    profiles: [{ id: 'friend', skills: [] }, { id: 'enemy', skills: [] }, {
      id: 'holder', skills: [{ id: 'hit', name: 'Hit', category: 'basic', plan: () => [{
        kind: 'attack', attack: { actor: 'enemy', label: 'Two hits', category: 'basic', element: 'physical',
          trueDamage: true, hits: [60, 55].map(flat => ({ flat, targets: ['holder'], crit: false })) },
      }] }],
    }],
  };
  const battle = new BattleRuntime(scene);
  const first = battle.advance();
  expect(first.window?.actor, first.diagnostic).toBe('holder');
  const before = battle.inspectEntity('holder');
  expect(before.resources.find(r => r.id === 'effective-shield')?.value).toBe(100);
  expect(before.effects.map(e => e.values?.[0]?.value)).toEqual([100, 80]);
  expect(projectSimulationPoints(battle).flatMap(p => p.metrics)).toContainEqual({
    metric: 'effectiveShield', entity: 'holder', value: 100,
  });
  battle.submit(first.window!.id, 'hit');
  const after = battle.advance();
  expect(after.status, after.diagnostic).toBe('waiting');
  const result = battle.inspectEntity('holder');
  expect(result.entity).toMatchObject({ hp: 985, counters: { removed: 2 } });
  expect(result.entity.counters.seen ?? 0).toBe(0);
  expect(result.resources.some(r => r.id === 'effective-shield')).toBe(false);
  expect(battle.history().filter(e => e.kind === 'damage').map(e => e.detail)).toMatchObject([
    { hpBefore: 1000, hpAfter: 1000, shieldAbsorbed: 60 },
    { hpBefore: 1000, hpAfter: 985, shieldAbsorbed: 40 },
  ]);
  expect(projectSimulationPoints(battle).filter(p => p.anchor.boundary === 'hit')
    .map(p => p.metrics.find(m => m.metric === 'shieldAbsorbed')?.value)).toEqual([60, 40]);
  expect(BattleRuntime.replay(scene, battle.exportReplay()).snapshot()).toEqual(after);
});

it('preserves uncapped replacement and rejects malformed capped applications atomically', () => {
  const state = setup();
  state.effects('test', [shield('shield', 40), shield('shield', 25)]);
  for (const invalid of [NaN, -1, 0, Infinity]) {
    expect(() => state.effects('test', [damage(10), shield('shield', 50, invalid)])).toThrow('Invalid HP shield cap');
  }
  expect(() => state.effects('test', [shield('shield', -1, 20)])).toThrow('Invalid HP shield');
  expect(state.view().modifiers).toMatchObject([{ id: 'shield', hpShield: 25 }]);
});
