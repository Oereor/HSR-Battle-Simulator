import { describe, expect, it } from 'vitest';
import { formationTargets } from '../../src/battle/formation.js';
import { contestsEncounter, isActive, isLiving, isPresent } from '../../src/battle/lifecycle.js';
import { buff, living } from '../../src/battle/profiles/queries.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { applyEffect, BattleState } from '../../src/battle/state.js';
import { Timeline } from '../../src/battle/timeline.js';
import type { BattleDefinition, Effect, EntityDefinition } from '../../src/battle/types.js';

function unit(id: string, team: EntityDefinition['team'], initialAgRatio = 1): EntityDefinition {
  return {
    id, name: id, profile: id, team, level: 80, slot: 1, initialAgRatio, energyMax: 100, initialEnergy: 75,
    stats: { hp: { mode: 'total', effective: 1000 }, spd: { mode: 'split', white: 100, convertible: 100, converted: 0 } },
  };
}

function definition(entities: readonly EntityDefinition[]): BattleDefinition {
  return { id: 'temporary-departure', version: 'test', entities, profiles: [], points: 3, pointLimit: 5, opening: [] };
}

describe('reversible field absence', () => {
  it('keeps the living instance, states and dependents until the last source releases it', () => {
    const store = new BattleState(definition([unit('member', 'ally'), {
      ...unit('summon', 'ally'), summoner: 'member', occupiesFormation: false,
    }]));
    const apply = (effect: Effect) => store.commit('test', (state, publish) => applyEffect(state, effect, 'test', publish));
    apply({ kind: 'modifier', modifier: { id: 'shield', key: 'shield', name: 'shield', holder: 'member', source: 'member',
      hpShield: 50, lifetime: { entity: 'member', turns: 2 } } });
    apply({ kind: 'counter', entity: 'member', key: 'charge', amount: 3 });

    expect(apply({ kind: 'temporarilyDepart', entity: 'member', key: 'first' }).map(fact => fact.kind))
      .toEqual(['entityTemporarilyDeparted']);
    expect(apply({ kind: 'temporarilyDepart', entity: 'member', key: 'first' })).toEqual([]);
    expect(apply({ kind: 'temporarilyDepart', entity: 'member', key: 'second' })).toEqual([]);
    const [absent, summon] = store.view().entities;
    expect(absent).toMatchObject({ lifecycle: 'alive', hp: 1000, energy: 75, counters: { charge: 3 }, temporaryDepartures: ['first', 'second'] });
    expect(isLiving(absent!)).toBe(true);
    expect(contestsEncounter(absent!)).toBe(true);
    expect(isPresent(absent!)).toBe(false);
    expect(isActive(summon!)).toBe(true);
    expect(living(store.view(), 'ally').map(target => target.definition.id)).toEqual(['summon']);
    expect(formationTargets(store.view().entities, 'ally', 'leftToRight')).toEqual([]);
    expect(store.current().timeline.project().flatMap(({ actions }) => actions.map(action => action.entity))).toEqual(['summon']);
    expect(store.view().modifiers).toMatchObject([{ id: 'shield', hpShield: 50, lifetime: { turns: 2 } }]);

    expect(apply({ kind: 'returnToBattle', entity: 'member', key: 'first' })).toEqual([]);
    expect(isActive(store.view().entities[0]!)).toBe(false);
    expect(apply({ kind: 'returnToBattle', entity: 'member', key: 'second' }).map(fact => fact.kind)).toEqual(['entityReturned']);
    expect(store.view().entities[0]).toMatchObject({ lifecycle: 'alive', hp: 1000, energy: 75, counters: { charge: 3 } });
    expect(formationTargets(store.view().entities, 'ally', 'leftToRight').map(target => target.definition.id)).toEqual(['member']);
  });

  it('freezes exact remaining action progress in a cloned timeline and restores the same slot at the new speed', () => {
    const timeline = new Timeline();
    timeline.add('returning', 0.375, 125);
    timeline.add('other', 0.75, 100);
    const action = timeline.project()[0]!.actions[0]!.id;
    timeline.moveToAV(10);
    timeline.reconcile(new Map([['returning', 125], ['other', 100]]), new Set(['returning']));
    const clone = timeline.clone();
    clone.moveToAV(40);
    clone.resetForWave(new Set(['returning', 'other']));
    expect(clone.gauge('returning')).toBe(2500);
    expect(clone.project().flatMap(({ actions }) => actions.map(slot => slot.entity))).toEqual(['other']);
    expect(clone.adjust({ kind: 'setActionReady', targets: [{ entity: 'returning' }] }, () => true)).toEqual([]);
    clone.reconcile(new Map([['returning', 200], ['other', 100]]));
    expect(clone.project()[0]).toMatchObject({ remainingAV: 12.5, actions: [{ id: action, effectiveSpeed: 200 }] });
    expect(timeline.av).toBe(10);
    expect(timeline.project().flatMap(({ actions }) => actions.map(slot => slot.entity))).toEqual(['other']);
  });

  it('makes a temporary departure eligible for an explicit reset without scheduling it before return', () => {
    const store = new BattleState(definition([unit('member', 'ally'), unit('body', 'ally')]));
    store.effects('test', [
      { kind: 'temporarilyDepart', entity: 'member', key: 'realm' },
      { kind: 'modifier', modifier: { id: 'mute', key: 'mute', name: 'mute', holder: 'body', source: 'body', blocksNaturalAction: true } },
    ]);
    const changed = store.effects('test', [{ kind: 'setActionReady', includeTemporarilyDeparted: true,
      targets: [{ entity: 'member' }, { entity: 'body' }] }]);
    expect(changed.filter(fact => fact.kind === 'agChanged')).toMatchObject([{ target: 'member', amount: -10_000 }]);
    expect(store.view().entities.map(({ ag }) => ag)).toEqual([0, 10_000]);
    expect(store.current().timeline.project()).toEqual([]);
    store.effects('test', [{ kind: 'returnToBattle', entity: 'member', key: 'realm' }]);
    expect(store.current().timeline.project()[0]).toMatchObject({ remainingAV: 0, actions: [{ entity: 'member' }] });
  });

  it('excludes absent skill targets and replays an explicit advance and a return at the new speed', () => {
    const fixture: BattleDefinition = {
      ...definition([unit('actor', 'ally', 0.5), unit('member', 'ally', 0.4), { ...unit('enemy', 'enemy'), natural: false }]),
      opening: [{ kind: 'temporarilyDepart', entity: 'member', key: 'area' }],
      profiles: [{ id: 'actor', skills: [{ id: 'basic', category: 'basic', name: 'basic',
        targets: () => ['actor', 'member', 'enemy'].map(id => ({ id, label: id })),
        plan: view => [
          { kind: 'advanceBatch', targets: [{ entity: 'member', ratio: 0.25 }] },
          { kind: 'advanceBatch', includeTemporarilyDeparted: true, targets: [{ entity: 'member', ratio: 0.25 }] },
          { kind: 'batch', effects: [
            { kind: 'returnToBattle', entity: 'member', key: 'area' },
            buff(view, 'actor', 'exit-speed', 'exit speed', 'member', [{ stat: 'spd', amount: 100 }]),
          ] },
        ],
      }] }, { id: 'member', skills: [] }, { id: 'enemy', skills: [] }],
    };
    const battle = new BattleRuntime(fixture);
    const skill = battle.advance().window!;
    battle.submit(skill.id, 'basic');
    const target = battle.advance().window!;
    expect(target.options.map(option => option.id)).toEqual(['actor', 'enemy']);
    const replay = BattleRuntime.replay(fixture, battle.exportReplay());
    expect(replay.snapshot()).toEqual(battle.snapshot());
    expect(replay.searchProgress().units.find(member => member.id === 'member'))
      .toMatchObject({ temporaryDepartures: ['area'], ag: 4_000 });
    battle.submit(target.id, 'enemy');
    let state = battle.snapshot();
    const member = () => state.entities.find(entity => entity.definition.id === 'member')!;
    for (let step = 0; step < 20 && member().ag === 4_000; step++) state = battle.step();
    expect(member()).toMatchObject({ temporaryDepartures: ['area'], ag: 1_500 });
    expect(state.queue.some(action => action.entity === 'member')).toBe(false);
    expect(BattleRuntime.replay(fixture, battle.exportReplay()).snapshot()).toEqual(state);
    for (let step = 0; step < 20 && member().temporaryDepartures; step++) {
      state = battle.step();
    }
    expect(state.diagnostic).toBeUndefined();
    expect(member().ag).toBe(1_500);
    expect(state.queue.find(action => action.entity === 'member')).toMatchObject({ remainingAV: 7.5, effectiveSpeed: 200 });
    expect(BattleRuntime.replay(fixture, battle.exportReplay()).snapshot()).toEqual(state);
  });
});
