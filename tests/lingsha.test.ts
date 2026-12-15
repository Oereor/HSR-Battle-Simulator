import { expect, it } from 'vitest';
import locked from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { BattleRuntime } from '../src/battle/runtime.js';
import { isFormationOccupant, isFormationTarget } from '../src/battle/formation.js';
import { lingshaOpening, lingshaPassive, lingshaProfiles } from '../src/battle/profiles/allies/lingsha.js';
import { sparklePassive } from '../src/battle/profiles/allies/sparkle.js';
import { composeEquipment } from '../src/battle/profiles/equipment.js';
import { createStatSeedFromPropertyContributions } from '../src/stat/database-seed.js';
import type { PlayerData } from '../src/battle/scene-types.js';
import type { BattleDefinition, EntityDefinition, Fact, Step } from '../src/battle/types.js';

const data = locked.players.find(player => player.id === 'lingsha') as PlayerData;
const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
const actor = data.id;
const seed = createStatSeedFromPropertyContributions(actor, data.properties).stats;
const ally: EntityDefinition = { id: actor, name: actor, profile: actor, level: data.level, slot: 1, team: 'ally',
  stats: seed, energyMax: 110, initialEnergy: 0, element: 'fire' };
function enemy(id: string, slot: number, toughness: number, weak: boolean): EntityDefinition {
  return { id, name: id, profile: 'enemy', level: 95, team: 'enemy', slot, natural: false,
    stats: { hp: white(1e6), def: white(1000) }, toughness, weaknesses: weak ? ['fire'] : [] };
}
const enemies = [enemy('weak', 1, 60, true), enemy('other', 2, 120, false), enemy('broken', 3, 30, true)];
function create(opening: Step[] = [], member: EntityDefinition = ally, targets = enemies,
  extra: Partial<BattleDefinition> = {}, technique = true) {
  const def: BattleDefinition = { id: 'summon-test', version: '1', points: 3, pointLimit: 5,
    profiles: [...lingshaProfiles(data), { id: 'enemy', skills: [] }], entities: [member, ...targets],
    opening: [...lingshaPassive(data), ...(technique ? lingshaOpening(data) : []), ...opening], ...extra };
  const battle = new BattleRuntime(def);
  const state = battle.advance();
  expect(state.status, state.diagnostic).not.toBe('blocked');
  return battle;
}
function submit(battle: BattleRuntime, id: string) {
  battle.submit(battle.snapshot().window!.id, id);
  const state = battle.advance();
  expect(state.status, state.diagnostic).not.toBe('blocked');
  return state;
}
function facts(battle: BattleRuntime, kind: Fact['kind']) {
  return battle.history().filter(e => e.kind === 'event' && e.label === kind).map(e => e.detail as Fact);
}
function remaining(battle: BattleRuntime) {
  return battle.inspectEntity(actor).resources.find(r => r.id === 'fuyuan-actions')!;
}
const rabbit = 'fuyuan:1';
const advance: Step = { kind: 'advanceBatch', targets: [{ entity: rabbit, ratio: 1 }] };

it('creates a non-formation battle event with its own speed and capped action resource', () => {
  const battle = create();
  const pet = battle.snapshot().entities.find(e => e.definition.id === rabbit)!;
  expect(isFormationTarget(pet)).toBe(false);
  expect(isFormationOccupant(pet)).toBe(false);
  expect(battle.snapshot().queue.find(a => a.entity === rabbit)?.effectiveSpeed).toBe(90);
  expect(remaining(battle)).toMatchObject({ value: 3, max: 5, holder: rabbit });
  expect(battle.inspectEntity('weak').effects.find(m => m.name === '醇醉')).toMatchObject({
    kind: 'debuff', parameters: { breakVulnerability: 0.2375 }, lifetime: { turns: 2 },
  });
  const state = submit(battle, 'skill');
  expect(state.points).toBe(2);
  expect(facts(battle, 'resourceChanged').find(e => e.resource?.before === 3)?.resource)
    .toMatchObject({ after: 5, requested: 6 });
  expect(facts(battle, 'entitySpawned').filter(e => e.target?.startsWith('fuyuan:'))).toHaveLength(1);
  expect(facts(battle, 'healed').every(f => f.target !== rabbit)).toBe(true);
});

it('resolves the area hit before selecting the extra fire-weak unbroken target in the same attack', () => {
  const battle = create([advance]);
  expect(remaining(battle).value).toBe(2);
  expect(facts(battle, 'attackEnded')).toMatchObject([{ actor, category: 'followUp' }]);
  expect(facts(battle, 'damage').filter(e => e.category === 'followUp').map(e => e.target))
    .toEqual(['weak', 'other', 'broken', 'weak']);
  expect(facts(battle, 'healed')).toMatchObject([{ actor, target: actor }]);
  expect(facts(battle, 'energyChanged')).toHaveLength(0);
});

it('triggers one emergency follow-up without spending an action and dispels the newest eligible debuff', () => {
  const marks = ['first', 'last'].map((id): Step => ({ kind: 'modifier', modifier: {
    id, key: id, source: 'weak', holder: actor, name: id, values: { debuff: 1 },
  } }));
  const battle = create([...marks, { kind: 'batch', effects: [1500, 50].map(amount =>
    ({ kind: 'loseHp', source: actor, target: actor, amount })) }]);
  expect(facts(battle, 'attackEnded')).toHaveLength(1);
  expect(battle.snapshot().modifiers.filter(m => m.values?.debuff && m.holder === actor).map(m => m.id)).toEqual(['first']);
  expect(remaining(battle).value).toBe(3);
  expect(battle.snapshot().modifiers.find(m => m.name === '遗爇')?.lifetime?.turns).toBe(1);
  expect(facts(battle, 'healed')[0]!.amount).toBeGreaterThan(0);
});

it('counts an actual HP loss from the recovery ceiling and cannot heal above that ceiling', () => {
  const battle = create([{ kind: 'modifier', modifier: {
    id: 'ate', key: 'ate', name: '吞噬', source: 'weak', holder: actor, hpRecoveryBlockedRatio: 0.5, dispellable: false,
  } }]);
  expect(facts(battle, 'hpChanged').filter(e => e.target === actor)).toMatchObject([{ hp: { kind: 'recoveryLimit' } }]);
  expect(facts(battle, 'attackEnded')).toHaveLength(1);
  const owner = battle.snapshot().entities.find(e => e.definition.id === actor)!;
  expect(owner.hp).toEqual(owner.maxHp / 2);
  expect(remaining(battle).value).toBe(3);
});

it('reads Giant Tree after the first recipient and adds Blade’s healing received to Lingsha’s bonus', () => {
  const team = locked.players as PlayerData[];
  const equipment = composeEquipment(data);
  const entities = team.map((p, i): EntityDefinition => ({
    id: p.id, profile: p.id, name: p.id, team: 'ally', level: p.level, slot: i + 1, natural: p.id === actor,
    stats: { heal_taken: { mode: 'split', convertible: 0, converted: 0 },
      ...createStatSeedFromPropertyContributions(p.id, p.properties).stats },
  }));
  const blade = team[2]!;
  const battle = create([
    ...equipment.flatMap(e => e.opening ?? []), ...sparklePassive(team[1]!),
    { kind: 'modifier', modifier: { id: 'wrath', key: 'wrath', name: '千锻魂', source: blade.id, holder: blade.id,
      resolved: [{ id: 'wrath-healing', source: { instanceId: 'wrath', effectId: 'wrath', entity: blade.id },
        target: { entity: blade.id, stat: 'heal_taken' }, operation: 'add', layer: 'convertible',
        value: blade.traceParameters['1507102']![2]! }] } },
    { kind: 'loseHp', source: blade.id, target: blade.id, amount: blade.stats.hp! - 2744 },
  ], ally, enemies, {
    entities: [...entities, ...enemies],
    profiles: [...team.slice(0, 3).map(p => ({ id: p.id, skills: [] })), { id: 'enemy', skills: [] },
      ...lingshaProfiles(data).map(p => p.id === actor ? { ...p, behaviors: equipment } : p)],
  });
  const heals = facts(battle, 'healed');
  const base = 3705.2559018682505 * 0.112 + 319.5;
  expect(heals.map(h => h.target)).toEqual(team.map(p => p.id));
  expect(heals[0]!.nominalAmount).toBeCloseTo(base * (1 + 0.345606 + 0.086548), 4);
  expect(heals[1]!.nominalAmount).toBeCloseTo(base * (1 + 0.345606 + 0.086548 + 0.12), 4);
  expect(heals[2]!.nominalAmount).toBeCloseTo(base * (1 + 0.345606 + 0.086548 + 0.12 + 0.50), 4);
  expect(Math.trunc(heals[2]!.hp!.after)).toBe(4251);
});

it('adds trace energy with regeneration efficiency and pays no SP on basic attack', () => {
  const battle = create([], ally, enemies, {}, false);
  submit(battle, 'basic');
  const state = submit(battle, 'weak');
  expect(state.entities.find(e => e.definition.id === actor)?.energy).toBeCloseTo(30 * (1 + data.stats.sp_rate!));
  expect(state.points).toBe(4);
  expect(remaining(battle).value).toBe(0);
});

it('supports exhaustion, a new summon generation and action advance on creation', () => {
  const battle = create([], { ...ally, initialAgRatio: 5 });
  expect(remaining(battle).value).toBe(0);
  expect(facts(battle, 'entityDeparted')).toMatchObject([{ target: rabbit }]);
  expect(facts(battle, 'attackEnded')).toHaveLength(3);
  submit(battle, 'skill');
  expect(remaining(battle)).toMatchObject({ holder: 'fuyuan:2', value: 3 });
  expect(facts(battle, 'agChanged').some(e => e.target === 'fuyuan:2')).toBe(true);
});

it('keeps the summon and its charges through a wave, resetting action progress and not reapplying the technique', () => {
  const battle = create([{ kind: 'advanceBatch', targets: [{ entity: rabbit, ratio: 0.9 }] },
    { kind: 'fixedDamage', source: actor, target: 'weak', amount: 1e7 }],
  ally, enemies.slice(0, 1), { nextWaves: [{ entities: [enemy('second', 1, 90, true)] }] });
  expect(battle.snapshot().wave).toBe(2);
  expect(remaining(battle)).toMatchObject({ holder: rabbit, value: 3 });
  expect(battle.snapshot().queue.find(a => a.entity === rabbit)!.remainingAV).toBeCloseTo(10000 / 90 - 10000 / 132.46);
  expect(battle.inspectEntity('second').effects.some(m => m.name === '醇醉')).toBe(false);
});

it('allows an ultimate queued during the natural follow-up to advance the next summon action', () => {
  const battle = create([advance], { ...ally, initialEnergy: 110 });
  expect(battle.snapshot().window).toMatchObject({ kind: 'postAction', actor: rabbit });
  battle.queueUltimate(actor, 'ultimate', battle.snapshot().window!.id);
  for (let i = 0; i < 5 && battle.advance().window?.kind === 'postAction'; i++) submit(battle, 'continue');
  expect(facts(battle, 'attackEnded').map(e => e.category)).toEqual(['followUp', 'ultimate', 'followUp']);
  expect(remaining(battle).value).toBe(1);
});

it('advances an existing summon by 100% with the ultimate and never creates one that way', () => {
  for (const technique of [false, true]) {
    const battle = create([], { ...ally, initialEnergy: 110 }, enemies, {}, technique);
    battle.queueUltimate(actor, 'ultimate', battle.snapshot().window?.id);
    battle.advance();
    expect(facts(battle, 'attackEnded')[0]).toMatchObject({ actor, category: 'ultimate' });
    expect(battle.inspectEntity('weak').effects.some(m => m.name === '醇醉')).toBe(true);
    expect(remaining(battle).value).toBe(technique ? 3 : 0);
    if (technique) expect(battle.snapshot().queue.find(a => a.entity === rabbit)?.remainingAV).toBe(0);
  }
});

it('allows a natural attack during owner control while suppressing the emergency attack', () => {
  const battle = create([
    { kind: 'modifier', modifier: { id: 'stun', key: 'stun', name: 'stun', holder: actor, source: 'weak',
      values: { debuff: 1 }, blocksAction: true } },
    { kind: 'loseHp', source: actor, target: actor, amount: 1600 }, advance,
  ]);
  expect(facts(battle, 'attackEnded')).toHaveLength(1);
  expect(remaining(battle).value).toBe(2);
  expect(battle.snapshot().modifiers.some(m => m.name === '遗爇' || m.key === 'stun')).toBe(false);
});

it('uses the pending-death fallback if the area hit depletes every enemy', () => {
  const battle = create([advance], ally, [{ ...enemy('one', 1, 30, false), stats: { hp: white(1), def: white(1) } }]);
  expect(facts(battle, 'damage').map(e => e.target)).toEqual(['one', 'one']);
  expect(facts(battle, 'entityDied')).toHaveLength(1);
  expect(facts(battle, 'energyChanged')).toHaveLength(1);
});

it('uses the live break effect and caps both conversions', () => {
  const battle = create([{ kind: 'modifier', modifier: { id: 'boost', holder: actor, key: 'boost', name: 'boost',
    source: actor, resolved: [{ id: 'boost/0', source: { instanceId: 'boost', effectId: 'boost', entity: actor },
      target: { entity: actor, stat: 'break_dmg' }, layer: 'convertible', operation: 'add', value: 2 }] } }]);
  const { effects } = battle.inspectEntity(actor);
  expect(effects.find(e => e.name === '朱燎')?.values?.map(v => v.value))
    .toEqual([seed.atk!.white! * 0.5, 0.2]);
});
