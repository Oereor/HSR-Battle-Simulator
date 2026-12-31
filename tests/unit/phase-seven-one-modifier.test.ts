import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { Effect, EntityDefinition, Fact, Modifier, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

function fixture(opening: readonly Step[], skill: readonly Step[] = []) {
  const stat = (white: number) => ({ white, mode: 'split' as const, convertible: white, converted: 0 });
  const entities: EntityDefinition[] = (['ally', 'enemy'] as const).map(team => ({
    id: team, profile: team, name: team, team, level: 80, slot: 1, natural: team === 'ally', energyMax: 100,
    stats: { hp: stat(1000), def: stat(500), spd: stat(100),
      crit_rate: { mode: 'total', effective: 0.5 }, crit_dmg: { mode: 'total', effective: 0.5 } },
  }));
  return new BattleRuntime({
    id: 'phase-seven-one-modifier', version: '1', opening, entities, points: 3, pointLimit: 5,
    profiles: entities.map(({ id }) => ({ id, skills: [
      { id: 'act', name: 'Act', category: 'basic', plan: () => skill },
      { id: 'wait', name: 'Wait', category: 'basic', plan: () => [] },
    ] })),
  }, { seed: 71 });
}

function mark(id: string, options: Partial<Modifier>): Effect {
  return { kind: 'modifier', modifier: { id, key: 'mark', name: id, holder: 'ally', source: 'ally', ...options } };
}

describe('Phase 7.1 B — simulator characterization', () => {
  it.each(['same', 'new'])('dispatches an in-flight replacement with a %s ID', mode => {
    const seen: string[] = [];
    const stacking = { policy: 'replace', group: 'test' } as const;
    const next = mode === 'same' ? 'old' : 'new';
    const replacement = mark(next, { stacking, stacks: 2, listeners: [
      { kind: 'modifierChanged', run: () => { seen.push('changed'); return []; } },
      { kind: 'modifierAdded', run: () => { seen.push('added'); return []; } },
      { kind: 'hpChanged', run: event => { seen.push('new:' + event.amount); return []; } },
    ] });
    const loss = (amount: number): Effect => ({ kind: 'loseHp', source: 'enemy', target: 'ally', amount });
    const battle = fixture([
      mark('writer', { listeners: [{ kind: 'hpChanged', priority: 1, run: event =>
        event.amount === -10 ? [replacement] : [] }] }),
      mark('old', { stacking, stacks: 1, listeners: [{ kind: 'hpChanged', run: (event, view) => {
        seen.push('old:' + event.amount + ':' + view.modifiers.find(m => m.id === 'old')?.stacks);
        return [];
      } }], onRemove: event => { seen.push('removed:' + event.reason); return []; } }),
      loss(10), loss(5),
    ]);
    expect(battle.advance().status).toBe('waiting');
    expect(seen).toEqual(mode === 'same'
      ? ['old:-10:2', 'changed', 'new:-5']
      : ['removed:replaced', 'added', 'new:-5']);
  });

  it.each(['same', 'new'])('charges end-of-turn refresh with a %s ID and expires children once', mode => {
    const removed: Array<[string | undefined, string | undefined]> = [];
    const onRemove = (event: Fact) => { removed.push([event.modifier?.id, event.reason]); return []; };
    const timed = (id: string) => mark(id, { stacking: { policy: 'replace', group: 'test' }, onRemove,
      lifetime: { entity: 'ally', turns: 2 } });
    const next = mode === 'same' ? 'old' : 'new';
    const battle = fixture([timed('old')], [timed(next), mark('child', { parent: next, onRemove })]);
    battle.submit(battle.advance().window!.id, 'act');
    let state = continuePostActions(battle);
    expect(state.modifiers.find(m => m.id === next)?.lifetime).toMatchObject(
      mode === 'same' ? { turns: 1, firstTurn: 1 } : { turns: 2, firstTurn: 2 });
    for (let i = 0; i < (mode === 'same' ? 1 : 2); i++) {
      battle.submit(state.window!.id, 'wait');
      state = continuePostActions(battle);
    }
    expect(state.modifiers).toEqual([]);
    expect(removed).toEqual([...(mode === 'new' ? [['old', 'replaced']] : []),
      [next, 'expired'], ['child', 'parentRemoved']]);
  });

  it('distinguishes extra actions, natural start/end and an explicit substitute clock', () => {
    const battle = fixture([
      mark('start', { lifetime: { entity: 'ally', boundary: 'start', turns: 2 } }),
      mark('end', { lifetime: { entity: 'ally', turns: 2 } }),
      mark('proxy', { lifetime: { entity: 'enemy', turns: 2 } }),
      { kind: 'substituteTurn', entity: 'enemy' },
      { kind: 'enqueue', request: { kind: 'extra', actor: 'ally', label: 'extra', steps: [] } },
    ]);
    const first = continuePostActions(battle);
    expect(battle.history().filter(e => e.label === 'extraTurnEnded')).toHaveLength(1);
    expect(first.modifiers.map(m => [m.id, m.lifetime?.turns])).toEqual([['start', 1], ['end', 2], ['proxy', 1]]);
    battle.submit(first.window!.id, 'wait');
    expect(continuePostActions(battle).modifiers.map(m => [m.id, m.lifetime?.turns])).toEqual([['end', 1], ['proxy', 1]]);
  });
});
