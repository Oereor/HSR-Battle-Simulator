import { expect, it } from 'vitest';
import { energyGain, teamEnergyTargets } from '../../src/battle/energy.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { Attack, BattleDefinition, EntityDefinition, Fact, Step } from '../../src/battle/types.js';

const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
function unit(id: string, slot: number, extra: Partial<EntityDefinition> = {}): EntityDefinition {
  return { id, name: id, profile: id, level: 80, slot, team: 'ally',
    stats: { hp: white(1000), def: white(100), spd: white(150 - slot), sp_rate: { mode: 'total', effective: 0.194 } }, ...extra };
}
const owner = unit('alpha', 1, { energyMax: 100, initialEnergy: 0 });
const pet = unit('sprite:1', 2, { energyOwner: 'summoner', summoner: owner.id, natural: false });
const foe = unit('one', 1, { team: 'enemy' });
const second = unit('two', 2, { team: 'enemy' });
const roster = [owner, pet, foe, second];
function run(opening: Step[], entities = roster, rules: Partial<BattleDefinition> = {}) {
  const def: BattleDefinition = { id: 'synthetic', version: '1', entities, opening, points: 3, pointLimit: 5,
    profiles: [...entities, ...(rules.nextWaves?.flatMap(w => w.entities) ?? [])].map(({ id }) => ({
      id, skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    })), ...rules };
  const battle = new BattleRuntime(def);
  const state = battle.advance();
  expect(state.status, state.diagnostic).not.toBe('blocked');
  const events = battle.history().filter(e => e.kind === 'event').map(e => e.detail as Fact);
  return { battle, events, gains: events.filter(e => e.kind === 'energyChanged'),
    energy: (id = owner.id) => state.entities.find(e => e.definition.id === id)?.energy };
}
function strike(actor: string, targets: string[], extra: Partial<Attack> = {}): Step {
  return { kind: 'attack', attack: { actor, category: 'basic', element: 'fire', label: 'attack',
    hits: [{ targets, flat: 10000, crit: false }], ...extra } };
}
const fixed = (affected: string): Step => ({ kind: 'compute', run: view => energyGain(view, {
  affected, source: 'external', origin: 'external', scaling: 'fixed', amount: 10,
}) });

it.each(['skill', 'additional', 'dot'] as const)('awards one defeat for %s', damageKind => {
  const { energy, gains } = run([strike(owner.id, [foe.id], { damageKind })]);
  expect(energy()).toBeCloseTo(11.94);
  expect(gains).toHaveLength(1);
});
it.each([true, false])('preserves kill credit and settles each victim once, deferred %s', deferDefeat => {
  const hit = { targets: [foe.id, second.id], flat: 50000, crit: false } as const;
  const { energy, gains, events } = run([strike(pet.id, [], { hits: [hit, hit], deferDefeat, trueDamage: true })]);
  expect(energy()).toBeCloseTo(23.88);
  expect(energy(pet.id)).toBe(0);
  expect(gains).toHaveLength(2);
  expect(events.filter(e => e.kind === 'entityDied').map(e => e.actor)).toEqual([pet.id, pet.id]);
  expect(gains[0]).toMatchObject({ actor: pet.id, target: owner.id, gain: { affected: pet.id, origin: 'defeat' } });
  expect(events.indexOf(gains[0]!)).toBeGreaterThan(events.findIndex(e => e.kind === 'entityDied'));
});
it('isolates rule overrides, additional rewards and replay identity', () => {
  const steps = [strike(owner.id, [foe.id])];
  const reduced = run(steps, roster, { defeatBaseEnergy: 5 });
  const normal = run(steps);
  expect(reduced.energy()).toBeCloseTo(5.97);
  expect(normal.energy()).toBeCloseTo(11.94);
  expect(reduced.battle.exportReplay().version).not.toBe(normal.battle.exportReplay().version);
  expect(run(steps, roster, { fieldListeners: [{ kind: 'entityDied', run: () =>
    [{ kind: 'energy', entity: owner.id, amount: 10 }] }] }).energy()).toBeCloseTo(21.94);
});
it('settles a delayed kill before wave transition', () => {
  const { events, energy } = run([{ kind: 'fixedDamage', target: foe.id, source: owner.id, amount: 1000 }],
    [owner, foe], { nextWaves: [{ entities: [second] }] });
  expect(energy()).toBeCloseTo(11.94);
  expect(events.findIndex(e => e.kind === 'waveClearing')).toBeGreaterThan(events.findIndex(e => e.kind === 'energyChanged'));
});
it('excludes phase change, departure and enemy self damage', () => {
  expect(run([strike(owner.id, [foe.id])], [owner, { ...foe, phaseHp: [1000, 1000] }, second]).gains).toEqual([]);
  expect(run([{ kind: 'depart', entity: foe.id, reason: 'leave' }, strike(second.id, [second.id])]).gains).toEqual([]);
});
it('keeps independent hits and skips lethal hits', () => {
  const attack = (flat: number, targets: string[]) => strike(foe.id, [], { hits: [{ targets, flat, crit: false, energyOnHit: 10 }] });
  expect(run([attack(20, [owner.id, pet.id])]).energy()).toBeCloseTo(23.88);
  expect(run([attack(10000, [pet.id])]).energy()).toBe(0);
});
it('selects holders once and routes single targets with independent sources', () => {
  const { energy, gains } = run([fixed(pet.id), { kind: 'compute', run: view => teamEnergyTargets(view).flatMap(affected =>
    energyGain(view, { affected, amount: 11.94, scaling: 'resolved', origin: 'external' })) }]);
  expect(energy()).toBeCloseTo(21.94);
  expect(gains[0]).toMatchObject({ actor: 'external', target: owner.id, amount: 10, gain: { affected: pet.id } });
});
it('reports actual gain after clipping and never creates a second gauge', () => {
  const { gains } = run([fixed(pet.id), fixed(pet.id)], [{ ...owner, initialEnergy: 97 }, pet, foe]);
  expect(gains).toMatchObject([{ amount: 3, gain: { requested: 10 } }]);
});
it('observes attributed recovery separately from ordinary energy gain', () => {
  const gaugeFree = unit('gauge-free', 3);
  const { events, gains } = run([{ kind: 'compute', run: view => [
    ...energyGain(view, { affected: pet.id, amount: 10, scaling: 'base', origin: 'skill', source: owner.id,
      recovery: { effectSource: 'synthetic/restore', tag: 'skillRecovery' } }),
    ...energyGain(view, { affected: gaugeFree.id, amount: 0, scaling: 'fixed', origin: 'skill', source: owner.id,
      recovery: { effectSource: 'synthetic/restore', tag: 'skillRecovery' } }),
    ...energyGain(view, { affected: gaugeFree.id, amount: 10, scaling: 'fixed', origin: 'equipment', source: owner.id,
      recovery: { effectSource: 'synthetic/wave-recovery' } }),
  ] }], [{ ...owner, initialEnergy: 97 }, pet, gaugeFree, foe]);
  const recovery = events.filter(event => event.kind === 'energyRecovery');
  expect(recovery).toMatchObject([
    { actor: owner.id, target: pet.id, gain: { amount: 10, requested: 11.94, rate: 0.194 },
      energyRecovery: { owner: owner.id, actual: 3, overflow: expect.closeTo(8.94) } },
    { actor: owner.id, target: gaugeFree.id, gain: { amount: 0, requested: 0, recovery: { tag: 'skillRecovery' } },
      energyRecovery: { actual: 0, overflow: 0 } },
    { actor: owner.id, target: gaugeFree.id, gain: { amount: 10, requested: 10, origin: 'equipment',
      recovery: { effectSource: 'synthetic/wave-recovery' } }, energyRecovery: { actual: 0, overflow: 0 } },
  ]);
  expect(recovery[1]!.energyRecovery).not.toHaveProperty('owner');
  expect(recovery[2]!.gain?.recovery).not.toHaveProperty('tag');
  expect(gains).toMatchObject([{ target: owner.id, amount: 3 }]);
});

it.each([false, true])('settles targeting and recovery independently with recovery listener %s', enableRecovery => {
  const primary = unit('primary', 3);
  const caster = { ...owner, initialEnergy: 100 };
  const progress: Step = { kind: 'counter', entity: primary.id, key: 'progress', amount: 1 };
  const definition: BattleDefinition = {
    id: 'ability-recovery', version: '1', entities: [caster, pet, primary, foe], opening: [], points: 3, pointLimit: 5,
    fieldListeners: [
      { kind: 'skillTargetsResolved', run: ({ skillTargeting }) => skillTargeting?.primary.includes(primary.id) ? [progress] : [] },
      { kind: 'energyRecovery', run: ({ target, gain }) => enableRecovery && target === primary.id &&
        gain?.recovery?.tag === 'skillRecovery' ? [progress] : [] },
    ],
    profiles: [caster, pet, primary, foe].map(({ id }) => ({ id, skills: [
      { id: 'wait', name: 'Wait', category: 'basic', plan: () => [] },
      ...(id === caster.id ? [{ id: 'assist', name: 'Assist', category: 'ultimate' as const, energyCost: 100,
        holdUltimateReservation: true,
        targets: () => [{ id: primary.id, label: primary.name }],
        abilityTargets: (_view, _actor, selected) => ({ ability: 'synthetic/assist', primary: [selected!], secondary: [pet.id] }),
        plan: view => energyGain(view, { affected: primary.id, source: caster.id, amount: 15,
          origin: 'skill', scaling: 'fixed', recovery: { effectSource: 'synthetic/assist/restore', tag: 'skillRecovery' } }),
      } satisfies import('../../src/battle/types.js').Skill] : []),
      ...(id === primary.id ? [{ id: 'release', name: 'Release', category: 'ultimate' as const,
        legal: (view: import('../../src/battle/types.js').BattleView) =>
          (view.entities.find(unit => unit.definition.id === primary.id)?.counters.progress ?? 0) >= 1,
        plan: () => [],
      }] : []),
    ] })),
  };
  const battle = new BattleRuntime(definition);
  battle.queueUltimate(caster.id, 'assist', battle.advance().window!.id);
  const selection = battle.advance().window!;
  expect(selection.kind).toBe('target');
  battle.submit(selection.id, primary.id);
  let outcome = battle.snapshot();
  let checkedBetweenEffects = false;
  const progressValue = () => outcome.entities.find(unit => unit.definition.id === primary.id)?.counters.progress;
  while (outcome.status === 'running') {
    outcome = battle.step();
    if (progressValue() !== 1 || battle.history().some(entry => entry.label === 'energyRecovery')) continue;
    checkedBetweenEffects = true;
    expect(battle.ultimateOptions()).toEqual([]);
    expect(() => battle.queueUltimate(primary.id, 'release')).toThrow('当前不能排入该终结技');
  }
  expect(outcome.status, outcome.diagnostic).not.toBe('blocked');
  expect(checkedBetweenEffects).toBe(true);
  expect(progressValue()).toBe(enableRecovery ? 2 : 1);
  expect(battle.ultimateOptions()).toMatchObject([{ actor: primary.id, skill: 'release' }]);
  const facts = battle.history().filter(entry => entry.kind === 'event').map(entry => entry.detail as Fact);
  const targeting = facts.find(fact => fact.kind === 'skillTargetsResolved');
  expect(targeting).toMatchObject({ actor: caster.id, skillTargeting: { ability: 'synthetic/assist', primary: [primary.id],
    secondary: [pet.id], timing: 'beforeUse' }, context: { skillUse: { skill: 'assist' } } });
  const recovery = facts.find(fact => fact.kind === 'energyRecovery');
  expect(recovery).toMatchObject({ target: primary.id, energyRecovery: { actual: 0 },
    context: { skillUse: { id: targeting!.context!.skillUse!.id } } });
  expect(facts.indexOf(targeting!)).toBeLessThan(facts.indexOf(recovery!));
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(battle.history());
});
it('keeps a wave-triggered recovery outside the skill context', () => {
  const recipient = unit('recipient', 2);
  const { events, battle } = run([{ kind: 'fixedDamage', target: foe.id, source: owner.id, amount: 1000 }],
    [owner, recipient, foe], { nextWaves: [{ entities: [second] }], fieldListeners: [
      { kind: 'waveStarted', run: (_event, view) => energyGain(view, { affected: recipient.id,
        origin: 'equipment', amount: 12, source: owner.id, scaling: 'fixed',
        recovery: { effectSource: 'synthetic/equipment/wave' } }) },
      { kind: 'energyRecovery', run: ({ target, gain }) => target === recipient.id && gain?.recovery?.tag === 'skillRecovery'
        ? [{ kind: 'counter', entity: recipient.id, key: 'progress', amount: 1 }] : [] },
    ] });
  const wave = events.find(event => event.kind === 'waveStarted');
  const recovery = events.find(event => event.kind === 'energyRecovery');
  expect(recovery).toMatchObject({ actor: owner.id, target: recipient.id, gain: { origin: 'equipment', requested: 12 },
    energyRecovery: { actual: 0, overflow: 0 } });
  expect(recovery?.context?.skillUse).toBeUndefined();
  expect(events.indexOf(wave!)).toBeLessThan(events.indexOf(recovery!));
  expect(battle.snapshot().entities.find(unit => unit.definition.id === recipient.id)?.counters.progress).toBeUndefined();
});
it('keeps pairs and summon generations separate', () => {
  const other = unit('beta', 3, { energyMax: 100, initialEnergy: 0 });
  const copy = unit('copy', 4, { energyOwner: 'summoner', summoner: other.id, natural: false });
  const next = { ...pet, id: 'sprite:2' };
  const result = run([{ kind: 'depart', entity: pet.id, reason: 'leave' }, { kind: 'spawn', entity: next },
    fixed(pet.id), fixed(next.id), fixed(copy.id), fixed(copy.id)], [...roster, other, copy]);
  expect(result.energy()).toBe(10);
  expect(result.energy(other.id)).toBe(20);
});
it('rejects invalid ownership, ordinary summons and absent gauges', () => {
  const ordinary = unit('ordinary', 3, { summoner: owner.id, natural: false });
  expect(run([fixed(ordinary.id), strike(ordinary.id, [foe.id])], [...roster, ordinary]).gains).toEqual([]);
  expect(run([fixed(pet.id)], [unit(owner.id, 1), pet, foe]).gains).toEqual([]);
  expect(() => run([], [owner, { ...pet, summoner: pet.id }, foe])).toThrow('Inactive summoner');
  expect(run([{ kind: 'depart', entity: owner.id, reason: 'leave' }, fixed(pet.id)], [...roster, unit('backup', 3)]).gains).toEqual([]);
});
it('uses the affected skill rate or an explicit rate owner and unlocks an ultimate', () => {
  const plain = { ...owner, initialEnergy: 90, stats: { ...owner.stats, sp_rate: { mode: 'total' as const, effective: 0 } } };
  const { battle, gains } = run([strike(owner.id, [foe.id], { deferDefeat: true })], [plain, pet, foe, second], {
    profiles: roster.map(({ id }) => ({ id, skills: [
      { id: 'wait', name: 'Wait', category: 'basic', plan: () => [] },
      { id: 'ultimate', name: 'Ultimate', category: 'ultimate', energyCost: 100, plan: () => [] },
    ] })),
  });
  expect(gains).toMatchObject([{ amount: 10, gain: { rate: 0 } }]);
  expect(battle.ultimateOptions().some(option => option.actor === owner.id)).toBe(true);
  battle.queueUltimate(owner.id, 'ultimate', battle.snapshot().window?.id);
  battle.advance();
  expect(battle.history().some(e => e.label === 'energyChanged' && (e.detail as Fact).amount === -100)).toBe(true);
  const result = run([{ kind: 'compute', run: view => [pet.id, owner.id].flatMap(rateOwner =>
    energyGain(view, { affected: pet.id, rateOwner, origin: 'skill', amount: 10, scaling: 'base' })) }],
  [{ ...plain, initialEnergy: 0 }, pet, foe]);
  expect(result.energy()).toBeCloseTo(21.94);
});
