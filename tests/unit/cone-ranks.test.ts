import { expect, it } from 'vitest';
import { importLocal } from '../../src/battle/import-local.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { coneFactories, setFactories, type EquipmentBehavior } from '../../src/battle/profiles/equipment.js';
import { instantiateCharacter, playerCatalog } from '../../src/battle/profiles/player-catalog.js';
import { entity } from '../../src/battle/profiles/queries.js';
import { punchline } from '../../src/battle/profiles/elation.js';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import type { BattleDamageTrace, BattleView, EntityDefinition, Fact, SkillCategory, Step } from '../../src/battle/types.js';
import baseline from '../../src/battle/data/player-skills.json' with { type: 'json' };
import phaseSixFour from '../../src/battle/data/player-phase-six-four.json' with { type: 'json' };
import baselineCones from './cone-reference.json' with { type: 'json' };

const forms = { ...baseline.forms, ...phaseSixFour.forms };
const reference = [...baselineCones, ...Object.values(phaseSixFour.cones)];
const wearers: Record<string, keyof typeof forms> = {
  Rogue: '1015/0', Warlock: '1308/0', Shaman: '1306/1', Priest: '1222/0',
  Memory: '1409/0', Warrior: '1310/1', Elation: '1501/0', Knight: '1414/0',
};
function build(form: keyof typeof forms, id: number, rank: number): NormalizedCharacterBuild {
  const { skills, servant } = forms[form] as {
    skills: { point?: string }[]; servant?: { skills: { point?: string }[] };
  };
  const [avatarId, enhanced] = form.split('/').map(Number);
  const points = new Set([...skills, ...servant?.skills ?? []].flatMap(s => s.point ? [s.point] : []));
  return {
    key: 'holder', avatarId: avatarId!, form: enhanced!, level: 80, promotion: 6, eidolon: 0, exRankIds: [],
    traces: [...points].map(pointId => ({ pointId, rawLevel: 1 })), relics: [],
    lightCone: { id, level: 80, promotion: 6, rank },
  };
}

it('covers the exact registered equipment IDs', () => {
  expect(Object.keys(coneFactories).map(Number).sort()).toEqual(reference.map(row => row.id).sort());
});

const rounds = reference.flatMap(cone => cone.ranks.map(rank => ({ ...rank, id: cone.id, path: cone.path })));

it.each(rounds)('$id S$rank imports and binds the locked configuration', ({ id, rank, path, params, properties }) => {
  const input = build(wearers[path]!, id, rank);
  const imported = importLocal({ detailInfo: { avatarDetailList: [{
    ...input, enhancedId: input.form, skillTreeList: input.traces.map(t => ({ pointId: Number(t.pointId), level: t.rawLevel })),
    equipment: { ...input.lightCone, tid: id },
  }] } });
  expect(imported.ok).toBe(true);
  if (!imported.ok) throw new Error('Import failed');
  const entry = imported.value.entries[0]!;
  if (!entry.ok) throw new Error(JSON.stringify(entry.diagnostics));
  expect(entry.value.lightCone?.rank).toBe(rank);
  const resolved = playerCatalog.resolve(entry.value);
  if (!resolved.ok) throw new Error(JSON.stringify(resolved.diagnostics));
  expect(resolved.value.player.lightCone).toMatchObject({ id, rank, params });
  expect(resolved.value.player.properties.filter(p => p.source === 'lightConeAbility')
    .map(({ propertyType, value }) => ({ propertyType, value }))).toEqual(properties);
  const instance = instantiateCharacter(entry.value, 1, 6);
  expect(instance.ok, JSON.stringify(instance.diagnostics)).toBe(true);
});

it.each([0, 6, 2.5])('rejects illegal superimposition %s', rank => {
  expect(playerCatalog.resolve(build('1015/0', 24001, rank))).toMatchObject({
    ok: false, diagnostics: [expect.objectContaining({ path: 'build.lightCone.rank', status: 'invalid' })],
  });
});

it.each(Object.values(phaseSixFour.cones))('leaves cone $id passive inactive on an incompatible Path', ({ id }) => {
  const instance = instantiateCharacter(build('1015/0', id, 5), 1, 6);
  if (!instance.ok) throw new Error(JSON.stringify(instance.diagnostics));
  expect(instance.diagnostics.some(item => item.code === 'CONE_INACTIVE')).toBe(true);
  expect(instance.value.profiles.every(profile => profile.behaviors?.every(behavior =>
    !behavior.skillUse?.some(hook => hook.id === 'cone/' + id)) ?? true)).toBe(true);
});

const holder = 'holder';
const ally = 'ally';
const spirit = 'spirit';
const foe = 'foe';
const check = (inspect: (view: BattleView) => void): Step => ({ kind: 'compute', run(view) { inspect(view); return []; } });
const cast = (category: SkillCategory, execute: readonly Step[] = [], options: {
  actor?: string; skill?: string; target?: string; servant?: boolean; primary?: readonly string[];
} = {}): Step => ({ kind: 'skillUse', use: {
  actor: options.actor ?? holder, category, skill: options.skill ?? category,
  ...(options.target ? { target: options.target } : {}), ...(options.servant ? { gameplayType: 'servant' } : {}),
  ...(options.primary ? { abilityTargets: () => ({ ability: 'test', primary: options.primary! }) } : {}),
  execute: () => execute,
} });
const strike = (options: { actor?: string; dot?: boolean; elation?: boolean; toughness?: number; flat?: number;
  crit?: boolean | 'roll' } = {}): Step => ({
  kind: 'attack', attack: {
    actor: options.actor ?? holder, label: 'test strike', category: 'skill', element: 'fire',
    ...(options.dot ? { damageKind: 'dot' } : {}),
    hits: [{ targets: [foe], ...(options.crit === 'roll' ? {} : { crit: options.crit ?? false }),
      ...(options.toughness ? { toughness: options.toughness } : {}),
      ...(options.elation ? { elation: { skillMultiplier: 1, effectivePunchline: 20 } } : { flat: options.flat ?? 10 }) }],
  },
});
const lose = (target: string, amount: number): Step => ({ kind: 'loseHp', source: target, target, amount });
const negative = (key: 'def' | 'spd'): Step => ({ kind: 'modifier', modifier: {
  id: key, key, name: key, holder: foe, source: ally, values: { debuff: 1 },
  resolved: [{ id: key, source: { entity: ally, instanceId: key, effectId: key }, target: { entity: foe, stat: key },
    layer: 'convertible', operation: 'whiteRatio', value: -0.1 }],
} });
const effect = (unit: string, stat: string, value: number) => check(v => expect(v.stat(unit, stat as Parameters<BattleView['stat']>[1])).toBeCloseTo(value));
const power = (unit: string, value: number) => check(v => expect(entity(v, unit)?.energy).toBeCloseTo(value));

function run(gear: EquipmentBehavior, steps: readonly Step[], supplied: {
  avatarId?: number; skill?: readonly Step[]; allySkill?: readonly Step[];
  second?: EquipmentBehavior; pointLimit?: number; nextWave?: boolean; spRate?: number;
} = {}) {
  const split = (amount: number) => ({ mode: 'split' as const, convertible: amount, converted: 0 });
  const white = (amount: number) => ({ ...split(amount), white: amount });
  const entities: EntityDefinition[] = [holder, ally, spirit, foe, 'reserve'].map((id, n) => ({
    id, name: id, profile: id, team: n < 3 ? 'ally' : 'enemy', slot: n < 3 ? n + 1 : n - 2, level: 80, element: 'fire',
    ...(id === holder && supplied.avatarId ? { avatarId: supplied.avatarId } : {}),
    ...(id === spirit ? { summoner: holder } : {}),
    ...(n < 3 ? { path: 'Elation', energyMax: 100, initialEnergy: 0 } : { toughness: 10, weaknesses: ['fire'] }),
    natural: n < 2,
    stats: {
      hp: white(10000), spd: white(150 - 20 * n), atk: white(100), def: white(1000),
      crit_rate: split(0), crit_dmg: split(0.5), all_dmg: split(0), effect_hit: split(0), effect_res: split(0),
      break_dmg: split(0), break_boost: split(0), sp_rate: split(supplied.spRate ?? 0),
      elation_dmg: split(0), merrymake: split(0),
    },
  }));
  const runtime = new BattleRuntime({
    id: 'cone-ranks', version: '1', entities, pointLimit: supplied.pointLimit ?? 5, points: 5,
    ...(supplied.nextWave ? { nextWaves: [{ entities: [{ ...entities[3]!, id: 'second-foe' }] }] } : {}),
    profiles: entities.map(({ id }) => ({ id, behaviors: id === holder ? [gear] : id === ally && supplied.second ? [supplied.second] : [],
      skills: [{ id: 'wait', name: 'Wait', category: 'basic',
        plan: () => id === holder ? supplied.skill ?? [] : id === ally ? supplied.allySkill ?? [] : [] }] })),
    opening: [...gear.opening ?? [], ...supplied.second?.opening ?? [], ...steps],
  }, { seed: 1 });
  let state = runtime.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  for (const actor of [supplied.skill ? holder : undefined, supplied.allySkill ? ally : undefined]) {
    if (!actor) continue;
    expect(state.window?.actor).toBe(actor);
    runtime.submit(state.window!.id, 'wait');
    state = runtime.advance();
    expect(state.status, state.diagnostic).toBe('waiting');
  }
  return runtime;
}

const damage = (run: BattleRuntime) => run.history().filter(row => row.kind === 'damage').map(row => row.detail as BattleDamageTrace);
const regular = (run: BattleRuntime) => damage(run).filter(row => row.kind === 'regular');
const events = (run: BattleRuntime, kind: Fact['kind']) => run.history().filter(row => row.kind === 'event' &&
  (row.detail as Fact).kind === kind).map(row => row.detail as Fact);

it.each([[1, 5], [5, 1], [5, 5]])('芳华待灼 S%i/S%i 同命途暴伤按最高值结算', (a, b) => {
  const bloom = (owner: string, rank: number) => coneFactories[21046]!(owner, {
    id: 21046, rank, level: 80, params: rank === 1 ? [0.16, 0.16] : [0.32, 0.32],
  });
  run(bloom(holder, a), [effect(holder, 'crit_dmg', 0.82), effect(ally, 'crit_dmg', 0.82),
    effect(spirit, 'crit_dmg', 0.5)], { second: bloom(ally, b) });
});

it.each([[1, 5], [5, 1], [5, 5]])('镜中故我 S%i/S%i 每波只固定回能一次，强来源退场后重新计算', (a, b) => {
  const mirror = (owner: string, rank: number) => coneFactories[23019]!(owner, {
    id: 23019, rank, level: 80, params: rank === 1 ? [0.6, 0.24, 3, 1.5, 10] : [1, 0.4, 3, 1.5, 20],
  });
  const removed = a === 5 ? holder : ally;
  const survivor = removed === holder ? ally : holder;
  const battle = run(mirror(holder, a), [
    power(holder, 20), power(ally, 20), lose(removed, 10000), lose(foe, 10000), lose('reserve', 10000),
  ], { second: mirror(ally, b), nextWave: true, spRate: 0.5 });
  expect(battle.snapshot().wave).toBe(2);
  const gains = events(battle, 'energyRecovery').filter(event => event.target === survivor);
  expect(gains.map(event => event.gain?.requested)).toEqual([20, a === b ? 20 : 10]);
  expect(gains.every(event => event.gain?.scaling === 'fixed' && event.gain.rate === 0)).toBe(true);
  expect(gains[1]?.actor).toBe(survivor);
});

it.each(rounds)('$id S$rank uses its rank-dependent parameters in battle', ({ id, rank, path, params: p }) => {
  const input = build(wearers[path]!, id, rank);
  const result = playerCatalog.resolve(input);
  if (!result.ok || !result.value.player.lightCone) throw new Error('Cone was not resolved');
  const gear = coneFactories[id]!(holder, result.value.player.lightCone);
  switch (id) {
    case 21015: {
      const battle = run(gear, [strike()]);
      expect(battle.history().find(row => row.kind === 'decision' && row.label.includes('攻陷'))?.detail)
        .toMatchObject({ probability: p[0] });
      expect(events(battle, 'modifierAdded').some(row => row.target === foe)).toBe(true);
      expect(battle.inspectEntity(foe).attributes.find(a => a.effective.ref.stat === 'def')?.effective.value).toBeCloseTo(1000 * (1 - p[1]!));
      break;
    }
    case 21018: {
      const battle = run(gear, [cast('ultimate')]);
      expect(events(battle, 'timelineAdjusted').map(row => row.amount)).toEqual([-10000 * p[0]!, -10000 * p[0]!]);
      break;
    }
    case 21021: {
      const battle = run(gear, []);
      expect(battle.snapshot().entities.find(unit => unit.definition.id === ally)?.energy).toBe(p[1]);
      break;
    }
    case 21044: {
      const rows = regular(run(gear, [negative('spd'), strike({ crit: true })]));
      expect(rows[0]?.result.critical.multiplier).toBeCloseTo(1.5 + p[1]!);
      break;
    }
    case 21046:
      run(gear, [effect(ally, 'crit_dmg', 0.5 + p[1]!)]);
      break;
    case 21056:
      run(gear, [effect(ally, 'break_boost', p[0]!)]);
      break;
    case 21064: {
      const [hit] = damage(run(gear, [cast('elation', [strike({ elation: true })])]));
      expect(hit?.result.vulnerability.sum).toBeCloseTo(p[1]!);
      break;
    }
    case 22000:
      run(gear, [negative('def'), strike(), power(holder, p[1]!)]);
      break;
    case 22006: {
      run(gear, [effect(ally, 'all_dmg', 0)], { avatarId: 1409 });
      const hits = regular(run(gear, [effect(spirit, 'all_dmg', p[1]!),
        cast('basic', [strike(), strike({ actor: spirit })], { skill: 'enhancedBasic' }),
        effect(spirit, 'all_dmg', p[1]!), effect(holder, 'all_dmg', p[1]!)], { avatarId: 8007 }));
      expect(hits.map(hit => hit.result.boost.sum)).toEqual(Array(2).fill(expect.closeTo(p[1]! + p[2]!)));
      break;
    }
    case 23004: {
      const hits = regular(run(gear, [cast('skill', [effect(holder, 'effect_hit', p[1]!), effect(holder, 'atk', 100 * (1 + p[2]!)),
        strike(), negative('def'), strike()]), effect(holder, 'effect_hit', 0), effect(holder, 'atk', 100)]));
      expect(hits.map(hit => hit.result.boost.sum)).toEqual([0, p[0]]);
      break;
    }
    case 23019: {
      const battle = run(gear, [power(holder, p[4]!), power(ally, p[4]!), cast('ultimate'), effect(ally, 'all_dmg', p[1]!)]);
      expect(events(battle, 'energyRecovery').map(event => event.gain?.recovery)).toEqual(
        expect.arrayContaining([{ effectSource: 'cone/23019' }]));
      expect(events(battle, 'pointsGained')).toEqual([]);
      break;
    }
    case 23034: {
      const selected = { target: ally, primary: [ally] };
      const battle = run(gear, [{ kind: 'points', amount: -2 },
        cast('ultimate', [], { target: holder, primary: [holder, ally] }),
        cast('skill', [], selected), cast('ultimate', [], selected), power(holder, 2 * p[0]!),
        effect(ally, 'all_dmg', 2 * p[1]!), effect(holder, 'all_dmg', 0)]);
      expect(battle.snapshot().points).toBe(4);
      break;
    }
    case 23044: {
      const hits = regular(run(gear, [strike(), cast('ultimate'), strike(), effect(holder, 'all_dmg', p[2]!)],
        { skill: [effect(holder, 'all_dmg', 0), strike()] }));
      expect(hits.map(hit => hit.result.defense.ignore)).toEqual(Array(3).fill(expect.closeTo(p[1]!)));
      expect(hits.map(hit => hit.result.boost.sum)).toEqual([0, expect.closeTo(p[2]!), 0]);
      expect(result.value.player.properties.some(property => property.propertyType === 'BaseSpeed' && property.value === p[0])).toBe(true);
      break;
    }
    case 23051: {
      const battle = run(gear, [lose(ally, 6000),
        cast('ultimate', [effect(ally, 'all_dmg', p[1]!), check(v => expect(entity(v, ally)?.hp).toBeCloseTo(4000 + 10000 * (p[4]! + p[5]!)))])]);
      expect(events(battle, 'healed').filter(event => event.target === ally).map(event => event.effectSource))
        .toEqual(['cone/23051', 'cone/23051']);
      break;
    }
    case 23025: {
      const battle = run(gear, [strike({ toughness: 10 })]);
      expect(damage(battle)[1]?.result.vulnerability.sum).toBeCloseTo(p[1]!);
      break;
    }
    case 23040: {
      const battle = run(gear, [], { skill: [lose(holder, 10), strike()], allySkill: [lose(spirit, 10000)] });
      expect(damage(battle)[0]?.result.defense.ignore).toBeCloseTo(p[1]!);
      expect(events(battle, 'timelineAdjusted').find(row => row.target === holder)?.amount).toBeCloseTo(-10000 * p[3]!);
      break;
    }
    case 23042: {
      const hits = regular(run(gear, [cast('skill'), check(v => expect(entity(v, ally)?.hp).toBeCloseTo(10000 * (1 - p[1]!))),
        cast('skill', [strike({ actor: spirit })], { actor: spirit, servant: true })]));
      expect(hits[0]?.result.vulnerability.sum).toBeCloseTo(p[3]!);
      expect(hits[1]?.result.base.damage).toBeCloseTo(30000 * p[1]! * p[5]!);
      break;
    }
    case 23046:
      run(gear, [effect(holder, 'atk', 100), cast('skill'), cast('skill'), effect(holder, 'atk', 100 * (1 + 2 * p[3]!))]);
      run(gear, [effect(holder, 'atk', 100 * (1 + p[2]!))], { pointLimit: p[1]! });
      break;
    case 23049: {
      const hits = regular(run(gear, [cast('skill', [strike({ actor: spirit })], { actor: spirit, servant: true }),
        effect(holder, 'all_dmg', p[2]!), lose(spirit, 10000), power(holder, p[3]!)]));
      expect(hits[0]?.result.defense.ignore).toBeCloseTo(p[1]!);
      expect(hits[0]?.result.boost.sum).toBeCloseTo(p[2]!);
      break;
    }
    case 23053: {
      const hits = damage(run(gear, [{ kind: 'points', actor: holder, amount: -4 },
        check(v => expect(v.pointLimit).toBe(7)), effect(ally, 'elation_dmg', p[3]!), strike({ elation: true })]));
      expect(hits[0]?.result.defense.ignore).toBeCloseTo(4 * p[5]!);
      break;
    }
    case 23054:
      run(gear, [effect(ally, 'crit_rate', p[1]!), effect(ally, 'crit_dmg', 0.5 + p[2]!),
        effect(holder, 'sp_rate', p[4]!), power(holder, p[5]!)]);
      break;
    case 23057: {
      const hits = damage(run(gear, [cast('ultimate', [], { target: holder }),
        check(v => expect(v.fieldResources?.[punchline]).toBe(p[2])), strike({ elation: true })]));
      expect(hits[0]?.result.defense.ignore).toBeCloseTo(p[1]!);
      break;
    }
    case 24001: {
      const [hit] = regular(run(gear, [lose(foe, 5000), strike({ flat: 100000, crit: 'roll' }),
        effect(holder, 'atk', 100 * (1 + p[3]!))]));
      expect(hit?.result.critical.probability).toBe(p[2]);
      break;
    }
    case 24003: {
      const [hit] = regular(run(gear, [cast('ultimate'), strike({ dot: true }),
        { kind: 'modifier', modifier: { id: 'dot', key: 'dot', name: 'dot', holder: foe, source: holder,
          dot: true } },
        strike({ flat: 100000 }), power(holder, p[3]! + 10)]));
      expect(hit?.result.boost.sum).toBeCloseTo(p[1]!);
      break;
    }
    case 24005:
      run(gear, [cast('skill'), effect(ally, 'all_dmg', p[1]!)]);
      break;
    default:
      throw new Error(`Missing rank scenario for ${id}`);
  }
});

it('re-equips from a fresh normalized build and isolates concurrent ranks', () => {
  const input = build('1015/0', 23046, 1);
  function cone(wearer: string, rank: number) {
    const result = playerCatalog.resolve({ ...input, lightCone: { ...input.lightCone!, rank } });
    if (!result.ok || !result.value.player.lightCone) throw new Error('Missing Equipment Profile');
    return coneFactories[23046]!(wearer, result.value.player.lightCone);
  }
  const s1 = cone(holder, 1);
  const s5 = cone(ally, 5);
  run(s1, [cast('skill'), cast('skill', [], { actor: ally }),
    effect(holder, 'atk', 110), effect(ally, 'atk', 120)], { second: s5 });
  run(cone(holder, 5), [effect(holder, 'atk', 100), cast('skill'), effect(holder, 'atk', 120)]);
  run(s1, [cast('skill'), effect(holder, 'atk', 110)]);
});

it('露莎卡仅为非装备者的首位角色提供攻击力', () => {
  const lushaka = (wearer: string) => setFactories['317/2']!(wearer, [0.05, 0.12]);
  run(lushaka(holder), [effect(holder, 'atk', 100), effect(ally, 'atk', 100)]);
  run(lushaka(ally), [effect(holder, 'atk', 112), effect(ally, 'atk', 100)]);
});

it('天才按目标量子弱点判定追加无视防御，竞技场逐击检查暴击率和技能类型', () => {
  const genius = setFactories['108/4']!(holder, [0.1, 0.1]);
  const arena = setFactories['309/2']!(holder, [0.08, 0.7, 0.2]);
  const result = run(genius, [
    check(view => {
      const hit = { targets: [foe], flat: 10 };
      const inspect = (category: 'skill' | 'ultimate', actor = holder) =>
        ({ attack: { actor, label: 'probe', category, element: 'fire' as const, hits: [hit] }, hit, target: foe });
      const weakness = (quantum: boolean): BattleView => ({
        ...view, entities: view.entities.map(unit => unit.definition.id !== foe ? unit :
          { ...unit, definition: { ...unit.definition, weaknesses: quantum ? ['quantum'] : [] } }),
      });
      expect(genius.hit!(inspect('skill'), weakness(false), holder)).toEqual({ defenseIgnore: 0.1 });
      expect(genius.hit!(inspect('skill'), weakness(true), holder)).toEqual({ defenseIgnore: 0.2 });
      expect(genius.hit!(inspect('skill', ally), weakness(true), holder)).toEqual({});
      const critical = (value: number): BattleView => ({ ...view, stat: () => value });
      expect(arena.hit!(inspect('skill'), critical(0.699), holder)).toEqual({});
      expect(arena.hit!(inspect('skill'), critical(0.7), holder)).toEqual({ boosts: 0.2 });
      expect(arena.hit!(inspect('ultimate'), critical(0.7), holder)).toEqual({});
    }),
  ]);
  expect(result.snapshot().window?.actor).toBe(holder);
});
