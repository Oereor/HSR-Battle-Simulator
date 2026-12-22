import { expect, it } from 'vitest';
import locked from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { BattleRuntime } from '../src/battle/runtime.js';
import { isFormationOccupant, isFormationTarget } from '../src/battle/formation.js';
import { lingshaOpening, lingshaPassive, lingshaProfiles } from '../src/battle/profiles/allies/lingsha.js';
import { sparklePassive } from '../src/battle/profiles/allies/sparkle.js';
import { composeEquipment } from '../src/battle/profiles/equipment.js';
import { resolveSkills } from '../src/battle/resolve-skills.js';
import { createStatSeedFromPropertyContributions } from '../src/stat/database-seed.js';
import type { PlayerData } from '../src/battle/scene-types.js';
import type { BattleDefinition, BreakDamageTrace, DamageTrace, EntityDefinition, Fact, Step } from '../src/battle/types.js';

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
  extra: Partial<BattleDefinition> = {}, technique = true, build = data) {
  const def: BattleDefinition = { id: 'summon-test', version: '1', points: 3, pointLimit: 5,
    profiles: [...lingshaProfiles(build), { id: 'enemy', skills: [] }], entities: [member, ...targets],
    opening: [...lingshaPassive(build), ...(technique ? lingshaOpening(build) : []), ...opening], ...extra };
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

function rankBuild(eidolon: number) {
  const { level, promotion, traces } = data;
  const resolution = resolveSkills({ level, promotion, traces, key: actor, avatarId: 1222, form: 0, eidolon,
    exRankIds: [], relics: [] });
  if (!resolution.ok) throw new Error(JSON.stringify(resolution.diagnostics));
  return { ...resolution.value, build: { ...data, ...resolution.value.player } };
}

function damage(battle: BattleRuntime) {
  return battle.history().filter(entry => entry.kind === 'damage').map(entry => entry.detail as DamageTrace | BreakDamageTrace);
}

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

it.each([0, 1, 6])('E%i gates efficiency and applies its DEF reduction to the first real break', eidolon => {
  const target = enemy('weak', 1, 30, true);
  const { build } = rankBuild(eidolon);
  const battle = create([advance], ally, [target], {}, true, build);
  const traces = damage(battle);
  expect(traces[0]).toMatchObject({ toughness: { efficiency: eidolon >= 1 ? 0.5 : 0 } });
  expect(traces.find(trace => trace.kind === 'break')?.result.defense).toMatchObject({ reduction: eidolon >= 1 ? 0.2 : 0 });
});

it('clears E1 DEF reduction when the target restores its real toughness', () => {
  const { build } = rankBuild(1);
  const target = enemy('weak', 1, 30, true);
  const attack = (toughness: number): Step => ({ kind: 'attack', attack: {
    actor, category: 'basic', label: '减防测试', element: 'fire',
    hits: [{ targets: [target.id], flat: 100, toughness }],
  } });
  const battle = create([attack(30), attack(0), { kind: 'restoreToughness', entity: target.id }, attack(0)],
    ally, [target], {}, false, build);
  expect(damage(battle).map(hit => hit.result.defense.reduction)).toEqual([0, 0.2, 0.2, 0]);
});

it('calculates E1 DEF reduction in a direct break without modifying a pending defeated target', () => {
  const { build } = rankBuild(1);
  const target = enemy('weak', 1, 60, true);
  const battle = create([{ kind: 'attack', attack: {
    actor, category: 'skill', label: '待结败击破', element: 'fire', deferDefeat: 'chain',
    hits: [{ targets: [target.id], flat: 1e7, toughness: 60 }],
  } }], ally, [target], {}, false, build);
  expect(damage(battle)).toMatchObject([
    { kind: 'regular', hpAfter: 0, result: { defense: { reduction: 0 } } },
    { kind: 'break', hpBefore: 0, origin: { layer: 'normal' }, result: { defense: { reduction: 0.2 } } },
  ]);
  expect(facts(battle, 'modifierAdded').some(event => event.modifier?.key === 'MAvatar_Lingsha_Rank01_PassiveStackProperty'))
    .toBe(false);
  expect(facts(battle, 'entityDied')).toHaveLength(1);
});

it.each([0, 1, 6])('E%i applies the DEF reduction to the same virtual toughness break damage', eidolon => {
  const { build } = rankBuild(eidolon);
  const target = enemy('weak', 1, 60, true);
  const fugue = { ...ally, id: 'fugue', profile: 'enemy', slot: 2, natural: false };
  const battle = create([
    { kind: 'depleteToughness', entity: target.id, source: target.id },
    { kind: 'extraToughness', entity: target.id, layer: { source: 'fugue', maximum: 20, remaining: 20,
      overflow: 'discard', recovery: 'remove', onBreak: 'damageOnly' } },
    { kind: 'attack', attack: { actor, category: 'basic', label: '虚韧性击破', element: 'fire',
      hits: [{ targets: [target.id], flat: 100, toughness: 30 }] } },
  ], ally, [target], { entities: [ally, fugue, target] }, false, build);
  const traces = damage(battle);
  expect(traces).toHaveLength(2);
  expect(traces[0]).toMatchObject({ result: { defense: { reduction: 0 } } });
  expect(traces[1]).toMatchObject({ kind: 'break', origin: { layer: 'extra' },
    result: { defense: { reduction: eidolon === 0 ? 0 : 0.2 } } });
});

it.each([1, 2, 3, 4, 5, 6])('E%i uses resolved skill IDs and applies the ultimate team buff before damage', eidolon => {
  const { levels, build } = rankBuild(eidolon);
  const expectedDeltas = [eidolon >= 5 ? 1 : 0, eidolon >= 5 ? 2 : 0, eidolon >= 3 ? 2 : 0, eidolon >= 3 ? 2 : 0];
  for (const [index, delta] of expectedDeltas.entries()) {
    expect(levels.find(row => row.skillId === 122201 + index)).toMatchObject({ delta });
  }
  const battle = create([], { ...ally, initialEnergy: 110 }, [enemy('weak', 1, 60, true)], {}, false, build);
  battle.queueUltimate(actor, 'ultimate', battle.snapshot().window!.id);
  battle.advance();
  const direct = damage(battle).find(trace => trace.kind === 'break');
  expect(direct?.origin.breakEffect).toBeCloseTo(data.stats.break_dmg! + (eidolon >= 2 ? 0.4 : 0));
  const hit = damage(battle).find(trace => trace.kind === 'regular')!;
  const attack = hit.reads.find(read => read.ref.stat === 'atk')!.value;
  expect(hit.result.base.damage).toBeCloseTo(attack * build.skills.ultimate!.params[0]!);
});

it.each([3, 4, 5, 6])('E%i evaluates the lowest absolute HP after the area heal', eidolon => {
  const byHP = { ...ally, id: 'by-hp', profile: 'enemy', slot: 2, natural: false, stats: { hp: white(4000) } };
  const byRatio = { ...byHP, id: 'by-ratio', slot: 3, stats: { hp: white(6500) } };
  const healer = { ...ally, stats: { ...ally.stats, hp: white(9000) } };
  const targets = [enemy('weak', 1, 120, true)];
  const { build } = rankBuild(eidolon);
  const battle = create([
    { kind: 'loseHp', source: 'weak', target: byHP.id, amount: 1100 },
    { kind: 'loseHp', source: 'weak', target: byRatio.id, amount: 2450 }, advance,
  ], healer, targets, { entities: [healer, byHP, byRatio, ...targets] }, true, build);
  const heals = facts(battle, 'healed');
  expect(heals.map(({ target }) => target)).toEqual([actor, byHP.id, byRatio.id, ...(eidolon >= 4 ? [byHP.id] : [])]);
  if (eidolon >= 4) {
    const attack = damage(battle)[0]!.reads.find(read => read.ref.stat === 'atk')!.value;
    const { params } = build.skills.talent!;
    expect(heals.at(-1)?.nominalAmount).toBeCloseTo(
      heals[0]!.nominalAmount! * (attack * 0.4) / (attack * params[2]! + params[3]!));
  }
});

it.each([5, 6])('E%i gates the four additional hits within a single follow-up and reduces resistance while Fuyuan lives', eidolon => {
  const { build } = rankBuild(eidolon);
  const target = enemy('weak', 1, 600, true);
  const battle = create([advance], ally, [target], {}, true, build);
  const hits = damage(battle).filter(trace => trace.kind === 'regular');
  expect(hits).toHaveLength(eidolon === 6 ? 6 : 2);
  expect(new Set(hits.map(hit => hit.attack)).size).toBe(1);
  expect(facts(battle, 'attackEnded')).toHaveLength(1);
  for (const hit of hits) expect(hit.result.resistance.reduction).toBe(eidolon === 6 ? 0.2 : 0);
  for (const hit of hits.slice(2)) {
    expect(hit.result.base.damage).toBeCloseTo(hit.reads.find(read => read.ref.stat === 'atk')!.value * 0.5);
    expect(hit.toughness).toMatchObject({ base: 15, potential: 22.5 });
  }
});

it('E6 applies to newly entered enemies and ends when Fuyuan departs', () => {
  const { build } = rankBuild(6);
  const target = enemy('new', 2, 120, true);
  const hit: Step = { kind: 'attack', attack: {
    actor, category: 'basic', label: '抗性测试', element: 'fire', hits: [{ targets: [target.id], flat: 100 }],
  } };
  const battle = create([{ kind: 'spawn', entity: target }, hit, { kind: 'depart', entity: rabbit, reason: '测试离场' }, hit],
    ally, enemies, {}, true, build);
  expect(damage(battle).map(trace => trace.result.resistance.reduction)).toEqual([0.2, 0]);
});
