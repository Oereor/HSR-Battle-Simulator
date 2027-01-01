import { describe, expect, it } from 'vitest';
import { createEntityProfile } from '../../src/battle/dsl/adapter.js';
import type { DslModifier, DslProfile, Trigger } from '../../src/battle/dsl/ast.js';
import { compileProfile } from '../../src/battle/dsl/validation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { EntityDefinition, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const self = { kind: 'self' } as const;
const apply = { kind: 'apply', key: 'mark', targets: self } as const;
const start: Trigger = { timing: 'sync', event: 'battleStarted', tasks: [apply] };
const loss: Step = { kind: 'loseHp', source: 'enemy', target: 'ally', amount: 5 };
const mark: DslModifier = { name: '刻印', match: 'source', reapply: 'stack', maxStacks: 2 };

function fixture(modifiers: DslProfile['modifiers'], triggers: Trigger[], opening: Step[] = [], partner = false) {
  const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
  const entities: EntityDefinition[] = (['ally', 'enemy'] as const).map(team => ({
    id: team, team, name: team, profile: team, level: 80, slot: 1, energyMax: 100, natural: team === 'ally',
    stats: { hp: split(1000), atk: split(200), spd: split(100), def: split(400),
      crit_rate: { mode: 'total', effective: 0 }, crit_dmg: { mode: 'total', effective: 0.5 } },
  }));
  if (partner) entities.push({ ...entities[0]!, id: 'partner', slot: 2, natural: false });
  const profile: DslProfile = {
    id: 'ally', dslVersion: 1, triggers, modifiers: modifiers ?? {},
    skills: [{ id: 'wait', name: '等待', category: 'basic', ability: 'idle' }],
    abilities: { idle: { tasks: [] } },
  };
  return new BattleRuntime({
    id: 'dsl-modifier', version: '1', entities, opening, points: 3, pointLimit: 5,
    profiles: [createEntityProfile(compileProfile(profile)), { id: 'enemy', skills: [] }],
  }, { seed: 71 });
}

describe('declarative modifier and trigger dispatch', () => {
  it.each(['holder', 'source', 'independent'] as const)('matches %s and removes only the acting source', match => {
    const targets = { kind: 'enemies' } as const;
    const add = { ...apply, targets };
    const battle = fixture({ mark: { ...mark, match } }, [
      { event: 'battleStarted', timing: 'sync', tasks: [add] },
      { event: 'entitySpawned', scope: 'target', timing: 'sync', tasks: [add] },
      { event: 'hpChanged', scope: 'target', timing: 'sync',
        tasks: [{ kind: 'remove', targets, key: 'mark', own: true }] },
    ], [loss], true);
    const snapshot = battle.advance();
    expect(snapshot.status).toBe('waiting');
    expect(snapshot.modifiers.map(m => [m.source, m.stacks])).toEqual(
      match === 'independent' ? [['partner', 1], ['partner', 1]] : [['partner', 2]]);
    expect(battle.history().filter(e => e.label === 'modifierRemoved')).toHaveLength(
      match === 'holder' ? 3 : match === 'source' ? 1 : 2);
  });

  it.each(['stack', 'replace'] as const)('rechecks listener identity on %s during dispatch', reapply => {
    const battle = fixture({
      mark: { ...mark, reapply, values: { hits: 0 }, triggers: [
        { event: 'hpChanged', scope: 'target', timing: 'sync', priority: 2,
          tasks: [{ kind: 'value', key: 'hits', amount: 1 }] },
        { event: 'hpChanged', scope: 'target', timing: 'sync',
          when: { kind: 'compare', op: 'ge', left: { kind: 'stacks', of: self, key: 'mark' }, right: 2 },
          tasks: [{ kind: 'energy', targets: self, amount: { kind: 'value', key: 'hits' } }] },
      ] },
    }, [start, { event: 'hpChanged', timing: 'sync', scope: 'target', priority: 3, tasks: [apply] }], [loss, loss]);
    const snapshot = battle.advance();
    expect(snapshot.status).toBe('waiting');
    expect(snapshot.modifiers).toMatchObject([{ stacks: reapply === 'stack' ? 2 : 1,
      values: { hits: reapply === 'stack' ? 2 : 0 } }]);
    expect(snapshot.entities[0]?.energy).toBe(reapply === 'stack' ? 3 : 0);
    expect(battle.history().filter(e => e.label === 'modifierRemoved')).toHaveLength(reapply === 'stack' ? 0 : 2);
  });

  it('refreshes at cap and expires the parent before its child, preserving removal values', () => {
    const battle = fixture({
      mark: { ...mark, maxStacks: 1, values: { reward: 4 }, stats: [{ stat: 'spd', amount: 25 }],
        lifetime: { clock: 'source', turns: 1, first: 'next', boundary: 'end' },
        triggers: [{ event: 'modifierAdded', scope: 'instance', timing: 'sync',
          tasks: [{ ...apply, key: 'child', parent: true }] }],
        onRemove: [{ kind: 'energy', targets: self, amount: { kind: 'value', key: 'reward' } }],
        onExpire: [{ kind: 'energy', targets: self, amount: 2 }] },
      child: { name: '余印', match: 'holder', reapply: 'refresh',
        onRemove: [{ kind: 'energy', targets: self, amount: 1 }] },
    }, [start, { event: 'skillStarted', scope: 'actor', timing: 'sync',
      when: { kind: 'compare', op: 'eq', left: { kind: 'points' }, right: 3 },
      tasks: [apply, { kind: 'points', amount: -1 }] }]);
    const first = continuePostActions(battle);
    expect(first.queue.find(e => e.entity === 'ally')?.effectiveSpeed).toBe(125);
    const parent = first.modifiers[0]!.id;
    const child = first.modifiers[1]!.id;
    battle.submit(first.window!.id, 'wait');
    const second = continuePostActions(battle);
    expect(second.modifiers).toMatchObject([{ id: parent, lifetime: { turns: 1, firstTurn: 2 } }, { id: child, parent }]);
    battle.submit(second.window!.id, 'wait');
    const third = continuePostActions(battle);
    expect(third.modifiers).toEqual([]);
    expect(third.entities[0]?.energy).toBe(7);
    expect(battle.history().filter(e => e.label === 'modifierRemoved').map(e => e.detail)).toMatchObject([
      { modifier: parent, reason: 'expired' }, { modifier: child, reason: 'parentRemoved' },
    ]);
  });

  it('claims synchronous and deferred reactions independently once per logical attack', () => {
    const hit = { targets: ['enemy'], flat: 5, crit: false };
    const attack: Step = { kind: 'attack', attack: { actor: 'ally', category: 'basic', element: 'fire',
      label: '双击', trueDamage: true, hits: [hit, hit] } };
    const battle = fixture({}, [
      { event: 'damage', timing: 'steps', scope: 'actor', oncePerAttack: true,
        tasks: [{ kind: 'energy', targets: self, amount: 10 }] },
      { event: 'damage', timing: 'sync', scope: 'actor', oncePerAttack: true,
        tasks: [{ kind: 'energy', targets: self, amount: 1 }] },
    ], [attack, attack]);
    const snapshot = battle.advance();
    expect(snapshot.status).toBe('waiting');
    expect(snapshot.entities[0]?.energy).toBe(22);
  });
});
