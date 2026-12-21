import { expect, it } from 'vitest';
import locked from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { BattleRuntime } from '../src/battle/runtime.js';
import { acheronFirstWave, armorBehavior } from '../src/battle/profiles/acheron-wave.js';
import { aggroTargets } from '../src/battle/profiles/aggro.js';
import { formationOccupants } from '../src/battle/formation.js';
import type { EnemyData } from '../src/battle/scene-types.js';
import type { BattleDefinition, EntityDefinition, Fact, Step } from '../src/battle/types.js';

const wave = locked.waves[0]!;
const first = acheronFirstWave(wave.enemies as EnemyData[], wave.summons as EnemyData[]);
const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const hero = (slot: number): EntityDefinition => ({
  id: 'hero' + slot, name: 'hero', profile: 'dummy', team: 'ally', level: 80, slot, energyMax: 200,
  stats: { hp: white(100000), spd: white(100 - slot), atk: white(1200), def: white(900),
    sp_rate: { mode: 'total', effective: 0.2 } },
});
function attack(target: string, toughness = 0, amount = 100, actor = 'hero1'): Step {
  return { kind: 'attack', attack: { actor, category: 'skill', label: 'multihit', element: 'thunder',
    hits: [1, 2].map(() => ({ targets: [target], toughness, flat: amount, crit: false })) } };
}
function run(opening: Step[] = [], roster = [1, 2, 3, 4].map(hero), stationary = false, extra: Partial<BattleDefinition> = {}) {
  const def: BattleDefinition = {
    id: 'front', version: '1', points: 3, pointLimit: 5, enemyCapacity: 5,
    entities: [...roster, ...first.entities.map(e => ({ ...e, natural: !stationary }))],
    profiles: [...first.profiles, { id: 'dummy', skills: [{ id: 'wait', name: 'wait', category: 'basic', plan: () => [] }] }],
    opening, ...extra,
  };
  const battle = new BattleRuntime(def);
  const state = battle.advance();
  expect(state.status, state.diagnostic).not.toBe('blocked');
  return battle;
}
function events(battle: BattleRuntime, kind: Fact['kind']) {
  return battle.history().filter(e => e.kind === 'event' && e.label === kind).map(e => e.detail as Fact);
}
const taunt: Step = { kind: 'modifier', modifier: { id: 'taunt', key: 'taunt', name: 'taunt', holder: 'eater',
  source: 'hero1', values: { taunt: 1, debuff: 1 } } };

it('sweeps from the left, surrounds the vanguard and directs both selected actions at the taunter', () => {
  const battle = run([taunt]);
  expect(events(battle, 'skillStarted').map(e => e.skill)).toEqual(['401301001', '401301005', '502302001', '502302002']);
  expect(events(battle, 'damage').map(e => e.target)).toEqual(['hero4', 'hero3', 'hero2', 'hero1', 'hero1']);
  expect(battle.history().filter(e => e.kind === 'damage').map(e => e.context.hit)).toEqual([1, 2, 3, 1, 2]);
  const state = battle.snapshot();
  expect(formationOccupants(state.entities, 'enemy').map(e => e.definition.profile))
    .toEqual(['strongman', 'claymore', 'strongman', 'eater']);
  expect(state.modifiers.find(m => m.name === '吞噬')).toMatchObject({
    holder: 'hero1', hpRecoveryBlockedRatio: 0.5, dispellable: false,
  });
  expect(state.entities.find(e => e.definition.id === 'hero1')!.hp).toBe(50000);
  expect(state.modifiers.filter(m => m.name === '战甲').map(m => m.stacks)).toEqual([6, 3, 3]);
});

it('consumes armor once per attack, restores scaled energy once, delays and applies distinct crack damage', () => {
  const battle = run(Array.from({ length: 7 }, () => attack('claymore')), [hero(1)], true);
  const state = battle.snapshot();
  expect(state.modifiers.find(m => m.name === '战甲')?.stacks).toBe(0);
  expect(events(battle, 'attackEnded')).toHaveLength(7);
  expect(events(battle, 'energyChanged').map(e => e.amount)).toEqual([36]);
  const hp = first.entities[0]!.stats.hp!.white!;
  const cracks = events(battle, 'fixedDamage').filter(e => e.actor === 'claymore');
  expect(cracks.every(e => e.excludeFromTotal)).toBe(true);
  expect(cracks.map(e => e.hp!.requested * -1)).toEqual([hp * 0.15, hp * 0.03]);
});

it('credits the last ordinary armor layer to the attacking Servant’s shared energy gauge', () => {
  const summoner = hero(1);
  const servant: EntityDefinition = { id: 'servant', name: 'Servant', profile: summoner.profile,
    team: 'ally', level: 80, slot: 2, summoner: summoner.id, natural: false,
    energyOwner: 'summoner', stats: { ...summoner.stats, sp_rate: { mode: 'total', effective: 0.4 } } };
  const battle = run(Array.from({ length: 6 }, () => attack('claymore', 0, 100, servant.id)), [summoner, servant], true);
  expect(events(battle, 'energyChanged')).toEqual([expect.objectContaining({ target: summoner.id, amount: 42,
    gain: expect.objectContaining({ affected: servant.id, rateOwner: servant.id, amount: 30 }) })]);
  expect(battle.snapshot().modifiers.find(m => m.name === '战甲')?.stacks).toBe(0);
});

it('uses Nikadory parameter order for the same shield callbacks', () => {
  const boss = (locked.waves[1]!.summons as EnemyData[]).find(m => m.monsterId === 4014012)!;
  const unit = { ...first.entities[0]!, natural: false, profile: 'boss' };
  const battle = run(Array.from({ length: 8 }, () => attack(unit.id)), [], true,
    { entities: [hero(1), unit], profiles: [{ id: 'boss', skills: [], behaviors: [armorBehavior(boss.skills['401401211']!)] },
      { id: 'dummy', skills: [{ id: 'wait', name: 'wait', category: 'basic', plan: () => [] }] }] });
  const hp = unit.stats.hp!.white!;
  expect(events(battle, 'fixedDamage').every(e => !e.excludeFromTotal)).toBe(true);
  expect(events(battle, 'fixedDamage').filter(e => e.actor === unit.id).map(e => e.hp!.requested * -1)).toEqual([hp * 0.1, hp * 0.01]);
  expect(events(battle, 'energyChanged').map(e => e.amount)).toEqual([36]);
});

it('keeps callbacks private in snapshots and historical checkpoints with one armor layer', () => {
  const battle = run(Array.from({ length: 5 }, () => attack('claymore')), [hero(1)], true);
  const mark = battle.snapshot().modifiers.find(m => m.name === '战甲');
  expect(mark?.stacks).toBe(1);
  expect(mark).not.toHaveProperty('beforeLethalHit');
  for (const cp of battle.inspectionCheckpoints()) expect(battle.checkpoint(cp.id)).toBeDefined();
});

it.each([false, true])('credits the last armor layer before defeat, deferred=%s', deferDefeat => {
  const hit = attack('claymore', 0, 1e8);
  if (hit.kind !== 'attack') throw new Error('expected an attack');
  const battle = run([...Array.from({ length: 5 }, () => attack('claymore')),
    { kind: 'attack', attack: { ...hit.attack, deferDefeat } }], [hero(1)], true);
  expect(events(battle, 'energyChanged').map(e => e.amount)).toEqual([36, 12]);
  const order = battle.history().filter(e => e.kind === 'event' &&
    (e.label === 'energyChanged' || e.label === 'entityDied' || (e.detail as Fact).reason === 'armorBroken'));
  expect(order.map(e => e.label)).toEqual(['modifierRemoved', 'energyChanged', 'entityDied', 'energyChanged']);
});

it('skips armor callbacks for reinforcements removed by the vanguard’s crack damage', () => {
  const spawn = first.profiles[0]!.skills.find(s => s.id === '401301005')!;
  const hp = first.entities[0]!.stats.hp!.white!;
  const battle = run([
    { kind: 'compute', run: v => spawn.plan(v, 'claymore') },
    ...Array.from({ length: 5 }, () => attack('claymore')),
    { kind: 'adjustHp', source: 'hero1', target: 'claymore', amount: -hp * 0.9 },
    { kind: 'compute', run: v => {
      const soldiers = v.entities.filter(e => e.definition.summoner === 'claymore').map(e => e.definition.id);
      return [
        attack(soldiers[0]!), attack(soldiers[0]!),
        { kind: 'attack', attack: { actor: 'hero1', category: 'skill', label: 'group hit', element: 'thunder',
          hits: [{ targets: ['claymore', ...soldiers], flat: 100, crit: false }] } },
      ];
    } },
  ], [hero(1)], true);
  expect(events(battle, 'entityDied').filter(e => e.reason === 'summonerDied')).toHaveLength(2);
  expect(events(battle, 'fixedDamage').map(e => e.target)).toEqual(['claymore']);
  expect(events(battle, 'energyChanged').filter(e => e.gain?.origin === 'external').map(e => e.amount)).toEqual([36]);
});

it('offers both positions for the sole remaining reinforcement', () => {
  const spawn = first.profiles[0]!.skills.find(s => s.id === '401301005')!;
  const battle = run([{ kind: 'compute', run: v => spawn.plan(v, 'claymore') }], [hero(1)], true, { enemyCapacity: 3 });
  expect(battle.history().find(e => e.label === '先锋·召唤位置')?.detail).toMatchObject({
    distribution: [{ id: 'before' }, { id: 'after' }],
  });
  expect(formationOccupants(battle.snapshot().entities, 'enemy')).toHaveLength(3);
});

function swallow(): Step {
  const skill = first.profiles[1]!.skills.find(s => s.id === '502302002')!;
  return { kind: 'compute', run: view => skill.plan(view, 'eater') };
}

it('returns stolen attack and HP cap in sixths, with break releasing the remaining balance', () => {
  const battle = run([swallow(), attack('eater')], [hero(1)], true);
  expect(battle.snapshot().modifiers.find(m => m.name === '饱腹')?.stacks).toBe(5);
  expect(battle.snapshot().entities[0]!.hp).toBeCloseTo(100000 * 7 / 12);
  const broken = run([swallow(), attack('eater', 270)], [hero(1)], true);
  expect(broken.snapshot().modifiers.some(m => m.name === '吞噬' || m.name === '饱腹')).toBe(false);
  expect(broken.snapshot().entities[0]!.hp).toBe(100000);
  expect(broken.inspectEntity('hero1').effects.find(m => m.name === '攻击提高')?.values?.[0]?.value).toBe(500);
});

it.each(['death', 'count'])('releases swallowed targets exactly once by %s', reason => {
  const battle = run([swallow(), ...reason === 'death' ? [attack('eater', 0, 1e8)]
    : Array.from({ length: 6 }, () => attack('eater'))], [hero(1)], true);
  expect(battle.snapshot().entities[0]!.hp).toBeCloseTo(100000);
  expect(battle.snapshot().modifiers.filter(m => m.name === '攻击提高')).toHaveLength(1);
  expect(battle.snapshot().modifiers.some(m => m.name === '吞噬' || m.name === '饱腹')).toBe(false);
});

it('uses path-specific weighted aggro and excludes summons for swallow', () => {
  const targets: Step = { kind: 'choose', input: 'random', label: 'aggro',
    options: v => aggroTargets(v, 'eater', true), select: () => [] };
  const battle = run([{ kind: 'modifier', modifier: { id: 'up', key: 'up', name: 'up', source: 'hero2', holder: 'hero2',
    values: { aggroRatio: 3 } } }, targets], [{ ...hero(1), path: 'Knight' }, { ...hero(2), path: 'Rogue' },
    { ...hero(3), summoner: 'hero2' }], true);
  expect(battle.history().find(e => e.label === 'aggro')?.detail).toMatchObject({
    distribution: [{ id: 'hero1', probability: 1 / 3 }, { id: 'hero2', probability: 2 / 3 }],
  });
});

it('keeps the two hits in one attack and pays the whole energy budget per target', () => {
  const battle = run([taunt]);
  const gains = events(battle, 'energyChanged').filter(e => e.target === 'hero1').map(e => e.amount);
  expect(gains).toHaveLength(2);
  expect(gains[0]).toBeCloseTo(3.6);
  expect(gains[1]).toBeCloseTo(8.4);
  const tasks = events(battle, 'attackEnded').filter(e => e.actor === 'eater');
  expect(tasks).toHaveLength(1);
});

it('charges on the second action and consumes both summons before summoning replacements', () => {
  const battle = run([taunt], [{ ...hero(1), initialAgRatio: 2.5, immuneToDebuffs: true }]);
  const state = battle.snapshot();
  expect(state.status, state.diagnostic).not.toBe('blocked');
  const chain = events(battle, 'skillStarted').filter(e => e.actor === 'claymore');
  expect(chain.map(e => e.skill)).toEqual([
    '401301001', '401301005', '401301002', '401301003', '401301004', '401301001', '401301005', '401301002',
  ]);
  expect(chain[3]?.context?.naturalTurn).not.toBe(chain[4]?.context?.naturalTurn);
  expect(state.entities.filter(u => u.definition.profile === 'strongman').map(e => e.hp > 0)).toEqual([false, false, true, true]);
  expect(events(battle, 'skillStarted').some(e => e.skill === '502302004')).toBe(true);
});

it('does not subtract armor for attached damage, damage over time, or a neutral field attack', () => {
  const hit = attack('claymore');
  if (hit.kind !== 'attack') throw new Error('expected an attack');
  const battle = run([
    { kind: 'attack', attack: { ...hit.attack, damageKind: 'additional' } },
    { kind: 'attack', attack: { ...hit.attack, damageKind: 'dot' } },
    { kind: 'attack', attack: { ...hit.attack, actor: 'hero2', trueDamage: true } },
  ], [hero(1), { ...hero(2), team: 'neutral', natural: false }], true);
  expect(battle.snapshot().modifiers.find(m => m.name === '战甲')?.stacks).toBe(6);
});

it('separates recovery limit writes from actual HP loss for an independent observer', () => {
  function observe(ratios: number[]) {
    const seen: number[] = [];
    const battle = run(ratios.map(hpRecoveryBlockedRatio => ({ kind: 'modifier', modifier: {
      id: 'limit', key: 'limit', name: 'limit', source: 'hero1', holder: 'hero1', hpRecoveryBlockedRatio,
    } })), [hero(1)], true, { fieldListeners: [{ kind: 'hpChanged', run(event, view) {
      expect(event.hp?.after).toBe(view.entities[0]!.hp);
      seen.push(view.entities[0]!.hp);
      return [];
    } }] });
    return { seen, hp: battle.snapshot().entities[0]!.hp };
  }
  expect(observe([0.5])).toEqual({ seen: [50000], hp: 50000 });
  expect(observe([0.25, 0.25, 0.5])).toEqual({ seen: [75000, 50000], hp: 50000 });
});

it.each([[0, 6], [15210, 5], [25000, 3], [50000, 0], [60000, 0]] as const)(
  'clamps only at crossed sixths after losing %i HP', (loss, changes) => {
    const marks: string[] = [];
    const caps: number[] = [];
    const battle = run([{ kind: 'loseHp', source: 'hero1', target: 'hero1', amount: loss }, swallow()], [hero(1)], true, {
      fieldListeners: [{ kind: 'modifierChanged', run(event, view) {
        if (event.modifier?.name === '吞噬') {
          marks.push(event.modifier.id);
          caps.push(event.modifier.hpRecoveryBlockedRatio!);
          expect(view.stat('hero1', 'atk')).toBeCloseTo(200);
          expect(view.modifiers.some(m => m.name === '饱腹')).toBe(false);
        }
        return [];
      } }],
    });
    const hp = events(battle, 'hpChanged').filter(e => e.hp?.kind === 'recoveryLimit');
    expect(hp).toHaveLength(changes);
    let before = 100000 - loss;
    for (const [i, e] of hp.entries()) {
      expect(e).toMatchObject({ actor: 'eater', target: 'hero1', hp: { before } });
      expect(e.context?.attack).toBeUndefined();
      expect(e.hp!.after).toBeCloseTo(100000 * (6 + changes - i - 1) / 12, 8);
      before = e.hp!.after;
    }
    expect(new Set(marks).size).toBe(1);
    expect(caps).toEqual([1 / 12, 2 / 12, 3 / 12, 4 / 12, 5 / 12, 0.5]);
    expect(battle.snapshot().modifiers.filter(m => m.name === '饱腹')).toHaveLength(1);
    expect(battle.snapshot().entities[0]!.hp).toBe(Math.min(50000, 100000 - loss));
  });
