import { expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { BattleState } from '../../src/battle/state.js';
import { permanentEcho } from '../../src/battle/profiles/elation.js';
import { pearlCaps } from '../../src/battle/profiles/allies/pearl.js';
import data from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import type { PlayerData } from '../../src/battle/scene-types.js';
import { elationOpening, instant, neutralProfile, pointsFor, punchline, rankedSpeed } from '../../src/battle/profiles/elation.js';
import type { BattleDefinition, EntityDefinition, EntityProfile, Step } from '../../src/battle/types.js';

const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
function unit(id: string, slot: number, speed: number, enemy = false): EntityDefinition {
  return { id, name: id, profile: id, team: enemy ? 'enemy' : 'ally', slot, level: 80,
    natural: !enemy, waveProgress: 'preserve', path: enemy ? '' : 'Elation', stats: { hp: split(100), def: split(100), spd: split(speed) } };
}
const members = ['a','b','c','d'].map((actor, priority) => ({ actor, priority, skill: 'perform' }));
function scenario(fixed?: number): BattleDefinition {
  const profiles: EntityProfile[] = members.map(({actor, priority}) => ({ id: actor, skills: [
    { id: 'basic', name: 'basic', category: 'basic', plan: () => [] },
    { id: 'perform', name: 'perform', category: 'elation', insertOnly: true,
      plan(view, id, _, summary): Step[] {
        const target = view.entities.find(e => e.definition.team === 'enemy' && e.hp > 0)!.definition.id;
        return [
          { kind: 'counter', entity: id, key: 'read', amount: pointsFor(view, summary) },
          { kind: 'attack', attack: { actor: id, label: id, category: 'elation', element: 'fire', damageKind: 'skill',
            hits: [{ targets: [target], crit: false, flat: priority === 1 ? 1000 : 5 }] } },
          { kind: 'fieldResource', key: punchline, amount: [10,15,0,0][priority]! },
        ];
      } },
  ] }));
  return { id: 'elation-test', version: '1', points: 3, pointLimit: 5,
    entities: [...members.map((m,i) => unit(m.actor,i+1,75-i)),unit('first',1,20,true)],
    nextWaves: [{ entities: [unit('second',1,20,true)] }],
    profiles: [...profiles, neutralProfile(members), { id: 'first', skills: [] }, { id: 'second', skills: [] }],
    fieldListeners: [{ kind: 'attackEnded', run(e) {
      return e.actor === 'a' && e.attack ? [{ kind: 'enqueue', request: { actor: 'a', label: 'deferred',
        kind: 'followUp', phase: { afterAttack: e.attack }, steps: [{ kind: 'points', amount: 1 }] } }] : [];
    } }],
    opening: [...elationOpening(members), { kind: 'fieldResource', key: punchline, amount: 36 },
      ...(fixed === undefined ? [] : [instant(members, fixed)])],
  };
}

it('retains one compound across waves and releases afterAttack follow-ups only after settlement', () => {
  const definition = scenario();
  const battle = new BattleRuntime(definition);
  const state = battle.advance();
  expect(state.status,state.diagnostic).toBe('waiting');
  expect(state.wave).toBe(2);
  expect(state.entities.slice(0,4).map(e=>e.counters.read)).toEqual([40,50,65,65]);
  expect(state.fieldResources?.[punchline]).toBe(1);
  expect(state.modifiers.filter(m=>m.stacks === 65)).toHaveLength(4);
  const history = battle.history();
  const done = history.filter(e=>e.kind === 'compoundCompleted');
  expect(done).toHaveLength(1);
  expect(done[0]?.detail).toMatchObject({completed:['a','b','c','d']});
  expect(history.find(e=>e.kind === 'requestStarted' && e.label === 'deferred')?.sequence).toBeGreaterThan(done[0]!.sequence);
  expect(state.points).toBe(4);
  expect(BattleRuntime.replay(definition,battle.exportReplay()).history()).toEqual(history);
});

it('fixed instant uses its own points and preserves gains', () => {
  const def = scenario(20);
  const state = new BattleRuntime({...def,entities:def.entities.map(e=>({...e,initialAgRatio:0.1}))}).advance();
  expect(state.status,state.diagnostic).toBe('waiting');
  expect(state.entities.slice(0,4).map(e=>e.counters.read)).toEqual([20,20,20,20]);
  expect(state.fieldResources?.[punchline]).toBe(69);
});

it.each([[0,50],[1,75],[2,75]] as const)('isolates permanent echo at ascension %i', (ascension, cap) => {
  const limits = pearlCaps(data.players.find(p => p.id === 'pearl') as PlayerData);
  const state = new BattleState(scenario());
  state.effects('temporary', [{ kind: 'modifier', modifier: { id: 'temp', name: 'temp', key: 'elation/echo',
    source: 'b', holder: 'a', stacks: 60, values: { ascension } } }]);
  const add = (amount: number) => {
    state.effects('echo', [permanentEcho(state.view(), 'a', amount, limits)]);
    return state.view().modifiers.find(m => m.id === 'elation/echo/a/permanent')?.stacks;
  };
  expect(add(20)).toBe(20);
  expect(add(100)).toBe(cap);
  expect(add(-5)).toBe(cap - 5);
  expect(state.view().modifiers.find(m => m.id === 'temp')?.stacks).toBe(60);
});

it('reorders live speeds without changing AG', () => {
  expect(rankedSpeed([100,100,100,100])).toBe(37.5);
  const state = new BattleState({ ...scenario(), entities: [unit('a',1,180),unit('b',2,136)], points: 3, pointLimit: 5 });
  for (const s of elationOpening(members)) {
    if (s.kind === 'spawn') state.effects('spawn',[s]);
    if (s.kind === 'compute') for (const b of s.run(state.view())) if (b.kind === 'batch') state.effects('open',b.effects);
  }
  expect(state.view().stat('aha','spd')).toBeCloseTo(129.6);
  state.commit('move',draft=>draft.timeline.move({n:20n,d:1n}));
  state.effects('buff',[{kind:'modifier',modifier:{id:'speed',name:'speed',key:'speed',holder:'b',source:'a',
    resolved:[{id:'bonus',source:{effectId:'speed',instanceId:'speed'},target:{entity:'b',stat:'spd'},
      operation:'add',layer:'convertible',value:64}]}}]);
  expect(state.view().stat('aha','spd')).toBe(138);
  expect(state.current().timeline.gauge('aha')).toBe(7408);
});

it('跨波时解除可驱散控制，跳过不可解除控制与离场成员，只给成功参演者发放', () => {
  const def = scenario();
  const battle = new BattleRuntime({ ...def, opening: [...def.opening,
    ...['a','c'].map(holder => ({ kind: 'modifier' as const, modifier: {
      id: holder + '/control', key: 'control', name: '控制', holder, source: holder,
      blocksAction: true, ...(holder === 'c' ? { dispellable: false as const } : {}),
    } })),
    { kind: 'depart', entity: 'd', reason: 'leave' },
  ] });
  const state = battle.advance();
  expect(state.wave, state.diagnostic).toBe(2);
  expect(battle.history().filter(e => e.kind === 'compoundCompleted').map(e => e.detail))
    .toMatchObject([{ completed: ['a','b'] }]);
  expect(state.modifiers.filter(m => m.stacks === 65).map(m => m.holder)).toEqual(['a','b']);
  expect(state.modifiers.filter(m => m.key === 'control').map(m => m.holder)).toEqual(['c']);
});
