import { expect, it } from 'vitest';
import locked from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { formationOccupants, formationTargets } from '../src/battle/formation.js';
import { actionDamageEntry } from '../src/battle/presentation.js';
import { BattleRuntime } from '../src/battle/runtime.js';
import { hearseWave } from '../src/battle/profiles/hearse.js';
import { BattleState, changeHp, enterPhase, entityAt } from '../src/battle/state.js';
import type { EnemyData } from '../src/battle/scene-types.js';
import type { BattleDefinition, EntityDefinition, Fact, Step } from '../src/battle/types.js';

const wave = locked.waves[1]!;
const kit = hearseWave(wave.enemies as EnemyData[], wave.summons as EnemyData[]);
const stat = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const members = [1, 2, 3, 4].map((slot): EntityDefinition => ({
  id: 'unit' + slot, profile: 'unit', slot, team: 'ally', level: 80, name: 'unit',
  stats: { all_dmg: { mode: 'split', convertible: 0, converted: 0 }, sp_rate: { mode: 'split', convertible: 0, converted: 0 }, hp: stat(100000), atk: stat(100), def: stat(1500), spd: stat(100 - slot) },
}));
const fixture: BattleDefinition = {
  id: 'linked', version: '1', points: 3, pointLimit: 5, enemyCapacity: 5,
  entities: [...members, ...kit.entities], opening: [],
  profiles: [...kit.profiles, { id: 'unit', skills: [{ id: 'wait', category: 'basic', name: 'wait', plan: () => [] }] }],
};

it('keeps one HP pool while tracing each cause and discards overkill on phase entry', () => {
  const s = new BattleState(fixture);
  const hp = entityAt(s.current(), 'hearse').hp;
  const events = s.commit('hit', (d, emit) => {
    changeHp(d, 'nikadory', -hp * 0.9, 'unit1', emit, 'damage');
    changeHp(d, 'hearse', -hp * 0.135, 'soul', emit, 'adjustment');
  });
  expect(events.filter(e => e.kind === 'phaseDepleted').map(e => e.target)).toEqual(['hearse']);
  expect(events.filter(e => e.hp?.kind === 'synchronization').map(e => e.target)).toEqual(['hearse','nikadory']);
  s.commit('enter', (d, emit) => enterPhase(d, 'hearse', emit));
  for (const id of ['hearse', 'nikadory']) expect(entityAt(s.current(), id)).toMatchObject({ hp, phase: 2 });
  expect(s.current().timeline.project()[0]).toMatchObject({ remainingAV: 0, actions: [{ entity: 'nikadory' }, { entity: 'hearse' }] });
  expect(() => new BattleState({ ...fixture, entities: fixture.entities.map(d => d.hpOwner ?
    { ...d, stats: { ...d.stats, hp: stat(1) } } : d) })).toThrow('Invalid shared HP');
});

it('lets the fighter attack twice before binding the party in mirrored order', () => {
  const battle = new BattleRuntime(fixture);
  const s = battle.advance();
  expect(s.status, s.diagnostic).toBe('waiting');
  const moves = battle.history().filter(e => e.label === 'skillStarted').map(e => (e.detail as Fact).skill);
  expect(moves).toEqual(['401401204','401401206','401402001']);
  const adds = s.entities.filter(e => e.definition.profile === 'conquest');
  expect(adds.map(e => e.definition.slot)).toEqual([1,2,4,5]);
  for (const [index, add] of adds.entries()) {
    expect(add.definition.natural).toBe(false);
    expect(add.definition.weaknesses).toEqual(wave.summons[1]!.weaknesses);
    expect(s.modifiers.find(m => m.source === add.definition.id && m.key === 'black-blood'))
      .toMatchObject({ holder: 'unit' + (4-index), hpRecoveryBlockedRatio: 0.5 });
  }
});

it('applies two independent 13.5% losses and releases only the corresponding partners', () => {
  const opening: Step[] = [{ kind: 'enqueue', request: {
    kind: 'ability', label: 'bind', actor: 'hearse', skill: '401402001',
  } }];
  const battle = new BattleRuntime({ ...fixture, opening, profiles: [...kit.profiles, {
    id: 'unit', skills: [{ id: 'test', category: 'basic', name: 'test', plan: v =>
      v.entities.filter(e => e.definition.profile === 'conquest').slice(0,2).map(e => ({
        kind: 'adjustHp', target: e.definition.id, source: 'unit1', amount: -e.maxHp,
      })) }],
  }], entities: fixture.entities.map(e => e.id === 'unit1' ? { ...e, initialAgRatio: 0 } : e) });
  const w = battle.advance().window!;
  battle.submit(w.id, 'test');
  const next = battle.advance();
  expect(next.status, next.diagnostic).toBe('waiting');
  const facts = battle.history().filter(e => e.label === 'hpChanged').map(e => e.detail as Fact);
  const losses = facts.filter(e => e.target === 'hearse' && e.actor?.startsWith('conquest/'));
  expect(losses).toHaveLength(2);
  const linked = battle.history().filter(e => e.label === 'hpChanged').flatMap(e => actionDamageEntry(e) ?? []);
  expect(linked.map(e => e.target)).toEqual(['hearse', 'hearse']);
  for (const hit of linked) expect(hit.amount).toBeCloseTo(wave.enemies[0]!.hp * 0.135);
  for (const loss of losses) expect(loss.amount).toBeCloseTo(-wave.enemies[0]!.hp * 0.135);
});

it('releases surviving conquest units and their marks before the phase changes', () => {
  const battle = new BattleRuntime({ ...fixture,
    entities: fixture.entities.map(e => e.id === 'unit1' ? { ...e, initialAgRatio: 0 } : e),
    opening: [{ kind: 'enqueue', request: { kind: 'ability', label: 'bind', actor: 'hearse', skill: '401402001' } }],
    profiles: [...kit.profiles, { id: 'unit', skills: [{ id: 'deplete', category: 'basic', name: 'deplete', plan: () => [
      { kind: 'adjustHp', target: 'nikadory', source: 'unit1', amount: -wave.enemies[0]!.hp },
    ] }] }],
  });
  const before = battle.advance();
  const adds = before.entities.filter(e => e.definition.profile === 'conquest' && e.hp > 0).map(e => e.definition.id);
  expect(adds).toHaveLength(4);
  battle.submit(before.window!.id, 'deplete');
  expect(battle.advance().diagnostic).toBeUndefined();
  const history = battle.history();
  const phase = history.findIndex(e => e.kind === 'event' && e.label === 'phaseStarted');
  expect(phase).toBeGreaterThan(0);
  const beforePhase = history.slice(0, phase);
  expect(beforePhase.filter(e => e.kind === 'event' && e.label === 'entityDeparted' &&
    (e.detail as Fact).reason === 'released').map(e => (e.detail as Fact).target)).toEqual(adds);
  expect(beforePhase.some(e => e.kind === 'event' && e.label === 'entityDied' && adds.includes((e.detail as Fact).target!))).toBe(false);
  const checkpoint = beforePhase.findLast(e => e.kind === 'checkpoint' && e.label === 'action')!;
  const depleted = battle.checkpoint(checkpoint.cause)!.snapshot;
  expect(depleted.modifiers.some(m => adds.includes(m.source))).toBe(false);
  expect(formationOccupants(depleted.entities, 'enemy').map(e => e.definition.id)).toEqual(['nikadory']);
  expect(formationTargets(depleted.entities, 'enemy', 'leftToRight')).toEqual([]);
});

it('retargets ten times in Skill14 and excludes the previous target when another is alive', () => {
  const battle = new BattleRuntime(fixture, { mode: 'observed' });
  const targets: string[] = [];
  for (let step = 0; step < 80 && targets.length < 10; step++) {
    const w = battle.advance().window!;
    if (w.label.startsWith('令昼与夜都焚毁')) {
      expect(w.options).toHaveLength(targets.length ? 3 : 4);
      expect(w.options.map(o => o.id)).not.toContain(targets.at(-1));
      targets.push(w.options[0]!.id);
    }
    battle.submit(w.id, w.options[0]!.id);
  }
  expect(targets).toHaveLength(10);
});

it('蓄力群攻击倒角色后只向仍存活的受击者授予荣耀', () => {
  const battle = new BattleRuntime({ ...fixture,
    entities: fixture.entities.map(e => e.id === 'unit4' ? { ...e, stats: { ...e.stats, hp: stat(1) } } : e),
    opening: [{ kind: 'enqueue', request: { actor: 'nikadory', kind: 'extraAction', skill: '401401209', label: '蓄力' } }],
  });
  const s = battle.advance();
  expect(s.diagnostic).toBeUndefined();
  expect(s.entities.find(e => e.definition.id === 'unit4')?.hp).toBe(0);
  expect(s.modifiers.filter(m => m.name === '荣耀').map(m => m.holder).sort()).toEqual(['unit1','unit2','unit3']);
});

it('shares delay batches and releases the pending follower from the next owner cycle', () => {
  const state = new BattleState(fixture);
  const timeline = () => state.current().timeline;
  const initial = timeline().project()[0]!;
  expect(initial.actions.map(a => a.entity)).toEqual(['nikadory', 'hearse']);
  const ids = initial.actions.map(a => a.id);
  expect(initial.candidates).toEqual([ids[0]]);
  for (const effect of [
    { kind: 'advanceBatch', targets: [{ entity: 'nikadory', ratio: -0.1 }] },
    { kind: 'breakDelay', reason: 'base', targets: [{ entity: 'nikadory', ratio: -0.25 }] },
  ] as const) {
    const events = state.effects('delay', [effect]).filter(e => e.kind === 'timelineAdjusted');
    expect(events.map(e => e.action)).toEqual(ids);
    expect(events[0]!.batch).toBeTruthy();
    expect(events[1]!.batch).toBe(events[0]!.batch);
    const pair = timeline().project().find(g => g.actions.some(a => a.entity === 'hearse'))!;
    expect(pair.actions.map(a => a.id)).toEqual(ids);
    expect(pair.candidates).toEqual([ids[0]]);
  }
  expect(timeline().project()[0]!.remainingAV).toBeCloseTo(13500 / 158.4);
  state.commit('begin', draft => {
    draft.timeline.move(draft.timeline.next().at);
    expect(draft.timeline.begin('nikadory')).toBe(ids[0]);
  });
  const facts = state.effects('advance', [{ kind: 'advanceBatch', targets: [{ entity: 'unit1', ratio: 1 }] }]);
  expect(facts.filter(e => e.kind === 'timelineAdjusted').map(e => e.target)).toEqual(['unit1']);
  const due = timeline().project()[0]!;
  expect(due.actions.map(a => a.entity)).toEqual(['unit1', 'hearse']);
  expect(due.candidates).toEqual([due.actions[0]!.id]);
  expect(due.actions[1]!.id).toBe(ids[1]);
});
