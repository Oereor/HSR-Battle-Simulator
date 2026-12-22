import { expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { pearlCaps, pearlProfile, pearlTechnique } from '../../src/battle/profiles/allies/pearl.js';
import { permanentEcho } from '../../src/battle/profiles/elation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';

const base = scene.players.find(p => p.avatarId === 1503)! as PlayerData;
const actor = base.id;
const value = (amount: number) => ({ mode: 'split' as const, convertible: amount, converted: 0 });

function unit(id: string, team: EntityDefinition['team'], slot: number, path?: string): EntityDefinition {
  return { id, name: id, profile: id, slot, team, level: 80, natural: id === actor,
    ...(path === undefined ? {} : { path }), element: 'ice',
    stats: { hp: value(team === 'enemy' ? 1e8 : 10_000), def: { mode: 'split', white: 500, convertible: 500, converted: 0 },
      spd: value(100), crit_rate: value(0), crit_dmg: value(0.5), effect_res: value(0),
      elation_dmg: value(id === 'a' ? 0.75 : 0), merrymake: value(0), heal_taken: value(0) } };
}

function fixture(eidolon: number, actions: (player: PlayerData) => Step[], partnerPath = 'Elation') {
  const resolved = resolveSkills({ key: actor, avatarId: base.avatarId, form: base.form, eidolon, level: base.level,
    promotion: base.promotion, traces: base.traces, exRankIds: [], relics: [] });
  if (!resolved.ok) throw new Error(JSON.stringify(resolved.diagnostics));
  const player = { ...base, ...resolved.value.player };
  const profile = pearlProfile(player);
  const entities = [unit(actor, 'ally', 1, 'Elation'), unit('a', 'ally', 2, partnerPath), unit('b', 'ally', 3),
    unit('foe', 'enemy', 1), unit('aha', 'neutral', 1)];
  const runtime = new BattleRuntime({ id: 'pearl-rank', version: '1', entities, points: 3, pointLimit: 5,
    profiles: [profile, ...entities.slice(1).map(({ id }) => ({ id, skills: [] }))], opening: actions(player) });
  const snapshot = runtime.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  const events = runtime.history().filter(e => e.kind === 'event').map(e => e.detail as Fact);
  const damage = runtime.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
  return { snapshot, damage, events };
}

function hit(source: string, targets: string[], flat: number): Step {
  return { kind: 'attack', attack: { actor: source, category: 'skill', label: '测试攻击', element: 'ice',
    deferDefeat: true, hits: [{ targets, flat, crit: false }] } };
}

it.each([0, 1, 6])('E%i 同一批次共享免死次数，最后一次归实际先受到致命命中的队友', eidolon => {
  const { events, snapshot } = fixture(eidolon, () => [
    hit('foe', ['a'], 100_000), hit('foe', ['b', 'a'], 100_000),
  ]);
  const revives = events.filter(e => e.kind === 'modifierRemoved' && e.reason === 'revived');
  expect(revives.map(e => e.target)).toEqual(eidolon > 0 ? ['a', 'b'] : []);
  const defeated = events.filter(e => e.kind === 'entityDied');
  expect(defeated.map(e => e.target)).toEqual(eidolon > 0 ? ['a'] : ['a', 'b']);
  expect(snapshot.entities.find(e => e.definition.id === 'b')?.hp).toBe(eidolon > 0 ? 5000 : 0);
});

it('抵御按实际可用额度封顶，下一段无法再次使用已耗尽的好活当赏', () => {
  let cap = 0;
  const { damage } = fixture(0, player => {
    cap = player.skills.talent!.params[4]!;
    return [{ kind: 'compute', run: view => [permanentEcho(view, actor, 1, pearlCaps(player))] },
      hit('foe', ['a', 'b'], 20_000)];
  });
  const hits = damage.filter(h => h.kind === 'regular');
  expect(hits).toHaveLength(2);
  expect(hits[0]?.absorbedDamage).toBeCloseTo(cap);
  expect(hits[0]?.creditedDamage).toBeCloseTo(hits[0]!.result.damage - cap);
  expect(hits[1]?.absorbedDamage).toBeUndefined();
});

it.each([3, 4, 6])('E%i 将欢愉技的一次附伤按正确倍率结算，第二次攻击不再附加', eidolon => {
  let ratio = 0;
  const { damage } = fixture(eidolon, player => {
    const skill = pearlProfile(player).skills.find(s => s.id === 'elation')!;
    ratio = player.skills.elation!.params[1]!;
    return [{ kind: 'skillUse', use: { actor, skill: skill.id, category: 'elation', execute: view => skill.plan(view, actor) } },
      hit('a', ['foe'], 10), hit('a', ['foe'], 10)];
  });
  const elation = damage.filter(h => h.kind === 'elation');
  expect(elation).toHaveLength(1);
  expect(elation[0]?.actor).toBe('a');
  expect(elation[0]?.result.baseDamage).toBeGreaterThan(0);
  const expected = eidolon >= 4 ? 2 * ratio : ratio;
  expect(elation[0]!.result.baseDamage / elation[0]!.result.levelBase).toBeCloseTo(expected);
});

it.each([[5, '150310'], [6, '150310'], [5, 'enhancedBasic'], [6, 'enhancedBasic']] as const)(
  'E%i 强化普攻 %s 分离实际攻击者和底本属性来源', (eidolon, skillId) => {
  const { damage } = fixture(eidolon, player => {
    const skill = pearlProfile(player).skills.find(s => s.id === skillId)!;
    return [...pearlTechnique(player, 'a'), hit('a', ['foe'], 10),
      { kind: 'skillUse', use: { actor, skill: skill.id, category: 'basic', execute: view => skill.plan(view, actor) } }];
  }, skillId === '150310' ? 'Harmony' : 'Elation');
  const partnerHit = damage.find(h => h.actor === 'a' && h.kind === 'regular');
  expect(partnerHit?.result.resistance.penetration).toBe(eidolon >= 6 ? 0.2 : 0);
  const extra = damage.find(h => h.kind === 'elation' && h.result.skillMultiplier === 2.4);
  if (eidolon < 6) expect(extra).toBeUndefined();
  else {
    expect(extra).toMatchObject({ actor, element: 'ice' });
    if (extra?.kind === 'elation') expect(extra.result.baseDamage / extra.result.levelBase).toBeCloseTo(2.4);
    expect(extra?.reads.some(read => read.ref.entity === 'a' && read.ref.stat === 'elation_dmg')).toBe(true);
  }
  });
