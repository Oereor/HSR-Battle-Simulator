import { expect, it } from 'vitest';
import locked from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { enemyCandidates } from '../src/battle/enemy-ai.js';
import { skillEligible } from '../src/battle/eligibility.js';
import { formationOccupants, formationTargets } from '../src/battle/formation.js';
import { actionDamageEntry } from '../src/battle/presentation.js';
import { BattleRuntime } from '../src/battle/runtime.js';
import { hearseWave } from '../src/battle/profiles/hearse.js';
import { BattleState, changeHp, enterPhase, entityAt } from '../src/battle/state.js';
import type { EnemyData } from '../src/battle/scene-types.js';
import type { BattleDefinition, BattleView, EntityDefinition, Fact, Skill, Step } from '../src/battle/types.js';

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

it.each([
  { charged: false, skill: '401401206' },
  { charged: true, skill: '401401210' },
])('天谴之矛二阶段 AIFlag=3，蛮神按实际蓄力状态选择 $skill 后推进至 4', ({ charged, skill }) => {
  const state = new BattleState(fixture);
  const actor = 'nikadory';
  state.commit('deplete', (draft, emit) => changeHp(draft, actor, -wave.enemies[0]!.hp, 'unit1', emit, 'damage'));
  state.commit('recover', (draft, emit) => enterPhase(draft, 'hearse', emit));
  // Breaking Titan Corpus removes the damage buff independently of UltraPrepare.
  state.effects('sequence', [
    { kind: 'counter', entity: actor, key: 'AIFlag', amount: 3, set: true },
    { kind: 'counter', entity: actor, key: 'chargingAction', amount: Number(charged), set: true },
  ]);

  const view = state.view();
  const unit = entityAt(state.current(), actor);
  expect(unit.phase).toBe(2);
  const profile = kit.profiles.find(row => row.id === unit.definition.profile)!;
  const candidates = enemyCandidates(profile.skills.filter(row => skillEligible(view, unit, row)), view, actor);
  expect(candidates.map(row => row.id)).toEqual([skill]);
  expect(candidates[0]!.plan(view, actor)).toContainEqual({
    kind: 'counter', entity: actor, key: 'AIFlag', amount: 4, set: true,
  });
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
    entities: fixture.entities.map(e => e.id === 'unit4' ? { ...e, stats: { ...e.stats, hp: stat(1) } }
      : e.id === 'unit1' ? { ...e, initialAgRatio: 0 } : e),
    opening: [{ kind: 'enqueue', request: { actor: 'nikadory', kind: 'extraAction', skill: '401401209', label: '蓄力' } }],
  });
  const s = battle.advance();
  expect(s.diagnostic).toBeUndefined();
  expect(s.entities.find(e => e.definition.id === 'unit4')?.hp).toBe(0);
  expect(s.modifiers.filter(m => m.name === '荣耀').map(m => m.holder).sort()).toEqual(['unit1','unit2','unit3']);
});

const sprite = (id: string): EntityDefinition => ({
  ...members[0]!, id, name: id, slot: 5, natural: false, summoner: 'unit1', energyOwner: 'summoner',
});
const gloryOf = (v: Pick<BattleView, 'modifiers'>, id: string) => v.modifiers.find(m => m.name === '荣耀' && m.holder === id)?.stacks;
const titanShield = (v: Pick<BattleView, 'modifiers'>) => v.modifiers.find(m => m.name === '泰坦神躯')?.stacks;
const read = (check: (v: BattleView) => void): Step => ({ kind: 'compute', run: v => { check(v); return []; } });
const charge: Step = { kind: 'enqueue', request: { actor: 'nikadory', kind: 'extraAction', skill: '401401209', label: '蓄力' } };
const strike = (actor: string, label: string, count = 1): Extract<Step, { kind: 'attack' }> => ({ kind: 'attack', attack: {
  actor, label, category: 'basic', element: 'quantum', hits: Array.from({ length: count }, () => ({
    targets: ['nikadory'], scaling: { stat: 'atk', ratio: 1 }, crit: false,
  })),
} });

function chargedBattle(steps: Step[], skills: Skill[] = [], overrides: Partial<BattleDefinition> = {}) {
  return new BattleRuntime({ ...fixture, opening: [charge],
    entities: [{ ...members[0]!, path: 'Memory', energyMax: 200, initialEnergy: 100, initialAgRatio: 0 },
      { ...members[1]!, energyMax: 100, natural: false },
      { ...members[2]!, id: 'unmarked', natural: false, selectable: false }, sprite('sprite-1'),
      ...kit.entities.map(unit => ({ ...unit, initialAgRatio: 1 }))],
    profiles: [...kit.profiles, { id: 'unit', skills: [...skills,
      { id: 'test', category: 'basic', name: 'test', plan: () => steps }] }], ...overrides,
  });
}

function playTestSkill(battle: BattleRuntime) {
  const before = battle.advance();
  expect(before.window?.options).toContainEqual(expect.objectContaining({ id: 'test' }));
  battle.submit(before.window!.id, 'test');
  expect(battle.advance().diagnostic).toBeUndefined();
}

it('synchronizes Glory on skill use and respawn, and subtracts once per independent attack from its real attacker', () => {
  const battle = chargedBattle([
    read(v => {
      expect([gloryOf(v, 'unit1'), gloryOf(v, 'sprite-1')]).toEqual([1, 1]);
      expect(titanShield(v)).toBe(12);
    }),
    { kind: 'skillUse', use: { actor: 'sprite-1', skill: 'servant', category: 'skill', gameplayType: 'servant', execute: () => [] } },
    read(v => expect([gloryOf(v, 'unit1'), gloryOf(v, 'sprite-1')]).toEqual([1, 1])),
    { kind: 'skillUse', use: { actor: 'unit1', skill: 'skill', category: 'skill', execute: () => [] } },
    read(v => {
      expect([gloryOf(v, 'unit1'), gloryOf(v, 'sprite-1')]).toEqual([2, 2]);
      for (const id of ['unit1', 'sprite-1']) {
        expect(v.stat(id, 'all_dmg')).toBeCloseTo(0.6);
        expect(v.stat(id, 'sp_rate')).toBeCloseTo(0.2);
        expect(v.modifiers.some(m => m.holder === id && m.immuneToControl)).toBe(false);
      }
    }),
    { kind: 'skillUse', use: { actor: 'unit1', skill: 'skill', category: 'skill', execute: () => [] } },
    { kind: 'depart', entity: 'sprite-1', reason: 'recall' },
    { kind: 'spawn', entity: sprite('sprite-2') },
    read(v => expect([gloryOf(v, 'unit1'), gloryOf(v, 'sprite-1'), gloryOf(v, 'sprite-2')]).toEqual([2, undefined, 2])),
    strike('sprite-2', 'multi-hit', 3),
    read(v => expect(titanShield(v)).toBe(10)),
    strike('unmarked', 'unmarked'),
    read(v => expect(titanShield(v)).toBe(10)),
    strike('unit2', 'independent 1'), strike('unit2', 'independent 2'),
    read(v => expect(titanShield(v)).toBe(8)),
    { kind: 'jointAttack', label: '连携', attacks: [strike('unit1', '忆师').attack, strike('sprite-2', '忆灵').attack] },
    read(v => expect(titanShield(v)).toBe(4)),
  ]);
  playTestSkill(battle);
});

it('synchronizes Glory when the ultimate takes over and before its target is selected', () => {
  const battle = chargedBattle([], [{ id: 'ultimate', name: 'ultimate', category: 'ultimate',
    energyCost: 100, targets: () => [{ id: 'nikadory', label: '蛮神' }], plan: () => [] }]);
  const before = battle.advance();
  battle.queueUltimate('unit1', 'ultimate', before.window!.id);
  expect(gloryOf(battle.snapshot(), 'unit1')).toBe(1);
  expect(before.window?.origin).toBe('postAction');
  battle.submit(before.window!.id, 'continue');
  const prepared = battle.advance();
  expect(prepared.window).toMatchObject({ origin: 'ultimateTarget' });
  expect([gloryOf(prepared, 'unit1'), gloryOf(prepared, 'sprite-1')]).toEqual([2, 2]);
  expect(battle.history().filter(e => e.kind === 'event' && e.label === 'ultimatePrepared')).toHaveLength(1);
  expect(battle.history().some(e => e.kind === 'event' && e.label === 'skillStarted' && (e.detail as Fact).skill === 'ultimate')).toBe(false);
  battle.submit(prepared.window!.id, 'nikadory');
  expect(battle.advance().diagnostic).toBeUndefined();
  expect(battle.history().filter(e => e.kind === 'event' && e.label === 'ultimatePrepared')).toHaveLength(1);
});

it.each([false, true])('breaks Titan Corpus once with Glory, including excess layers=%s', excess => {
  const battle = chargedBattle([
    { kind: 'skillUse', use: { actor: 'unit1', skill: 'skill', category: 'skill', execute: () => [] } },
    ...Array.from({ length: 5 }, () => strike('sprite-1', 'shielded')),
    ...(excess ? [strike('unit2', 'one layer')] : []),
    read(v => expect(titanShield(v)).toBe(excess ? 1 : 2)),
    strike('unmarked', 'before the break'), strike('sprite-1', 'break', 3),
    read(v => {
      expect(titanShield(v)).toBeUndefined();
      expect(v.modifiers.find(m => m.name === '战甲' && m.holder === 'nikadory')?.stacks).toBe(0);
      expect(v.stat('nikadory', 'all_dmg')).toBe(0);
    }),
    { kind: 'depart', entity: 'sprite-1', reason: 'recall' }, { kind: 'spawn', entity: sprite('sprite-2') },
    read(v => expect(gloryOf(v, 'sprite-2')).toBe(2)),
    strike('unmarked', 'after the break'),
  ]);
  playTestSkill(battle);
  const history = battle.history();
  const events = (kind: Fact['kind']) => history.filter(e => e.kind === 'event' && e.label === kind).map(e => e.detail as Fact);
  const crack = events('fixedDamage').filter(e => e.hp?.requested === -wave.enemies[0]!.hp * 0.1);
  expect(crack).toHaveLength(1);
  expect(events('timelineAdjusted').filter(e => e.context?.attack === crack[0]!.context?.attack).map(e => e.target))
    .toEqual(['nikadory', 'hearse']);
  const gains = events('energyChanged').filter(e => e.gain?.origin === 'external');
  expect(gains.map(e => [e.target, e.amount])).toEqual([['unit1', 36], ['unit2', 16.5]]);
  const damage = (label: string) => (history.find(e => e.kind === 'damage' && e.label === label)?.detail as { result: { damage: number } }).result.damage;
  expect(damage('before the break')).toBeCloseTo(damage('after the break') * 0.7);
});

it('clears Glory and Titan Corpus on phase recovery and restores ordinary armor', () => {
  const battle = chargedBattle([{ kind: 'adjustHp', target: 'nikadory', source: 'unit1', amount: -wave.enemies[0]!.hp }], [], {
    stopAfterPhase: { wave: 1, entity: 'hearse', phase: 2 },
  });
  playTestSkill(battle);
  const state = battle.snapshot();
  expect(state.entities.find(e => e.definition.id === 'hearse')?.phase).toBe(2);
  expect(gloryOf(state, 'unit1')).toBeUndefined();
  expect(gloryOf(state, 'sprite-1')).toBeUndefined();
  expect(titanShield(state)).toBeUndefined();
  expect(state.modifiers.some(m => m.key === 'nikadory-charge')).toBe(false);
  expect(state.modifiers.find(m => m.name === '战甲' && m.holder === 'nikadory')?.stacks).toBe(7);
});

it('ends an unbroken charge by restoring ordinary armor as part of the finishing skill', () => {
  const battle = chargedBattle([], [], {
    opening: [charge, { kind: 'enqueue', request: { actor: 'nikadory', kind: 'extraAction', skill: '401401210', label: '结束蓄力' } }],
  });
  const first = battle.advance();
  expect(first.diagnostic).toBeUndefined();
  const action = battle.history().find(entry => entry.kind === 'event' && entry.label === 'skillStarted' &&
    (entry.detail as Fact).skill === '401401210');
  expect(action).toBeDefined();
  const end = battle.inspectionCheckpoints().find(entry => entry.action === action?.context.action && entry.boundary === 'action');
  const state = battle.checkpoint(end!.id)!.snapshot;
  expect(gloryOf(state, 'unit1')).toBeUndefined();
  expect(gloryOf(state, 'sprite-1')).toBeUndefined();
  expect(titanShield(state)).toBeUndefined();
  expect(state.modifiers.find(m => m.name === '战甲' && m.holder === 'nikadory')?.stacks).toBe(7);
});

it('resolves the Hearse strike from its own caster and excludes Servants from the HP-based damage', () => {
  const battle = chargedBattle([], [], { opening: [charge,
    { kind: 'modifier', modifier: { id: 'test-sign', source: 'hearse', holder: 'unit1', key: 'hearse-fear', name: '畏怖' } },
    { kind: 'enqueue', request: { actor: 'hearse', kind: 'ability', skill: '401402003', label: '天谴之矛攻击' } },
  ] });
  expect(battle.advance().diagnostic).toBeUndefined();
  const facts = battle.history().filter(e => e.kind === 'event' && e.context.skill === '401402003').map(e => e.detail as Fact);
  expect(facts.filter(e => e.kind === 'attackEnded')).toEqual([
    expect.objectContaining({ actor: 'hearse', targets: ['unit1', 'unit2'] }),
  ]);
  const controls = facts.filter(e => e.kind === 'modifierAdded' && String(e.modifier).includes('MCommon_Confine'));
  expect(controls).toEqual([expect.objectContaining({ actor: 'hearse', target: 'unit1' })]);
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
