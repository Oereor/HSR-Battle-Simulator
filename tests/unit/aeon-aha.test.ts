import { expect, it } from 'vitest';
import { acceptancePreset } from '../../src/index.js';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { aeonAhaProfile } from '../../src/battle/profiles/allies/aeon-aha.js';
import { elationOpening, instant, neutralProfile, punchline } from '../../src/battle/profiles/elation.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, ElationDamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';

const data = scene.players.find(p => p.avatarId === 1511)! as PlayerData;
const profile = aeonAhaProfile(data);
const actor = data.id;
const template = acceptancePreset('elation-moc').configuration.party.find(entry => entry.build.avatarId === 1511)!.build;
const members = [{ actor, priority: 0, last: true, skill: 'elation' }];
const white = (n: number) => ({ mode: 'split' as const, white: n, convertible: n, converted: 0 });
const ratio = (convertible: number) => ({ mode: 'split' as const, convertible, converted: 0 });
const entities = [actor, 'ally', 'enemy'].map((id, i): EntityDefinition => ({
  id, profile: id, slot: i + 1, name: id, team: i === 2 ? 'enemy' : 'ally', level: 80,
  path: i === 0 ? 'Elation' : '', stats: { hp: white(1000000), def: white(1000), spd: white(i ? 90 : 160),
    elation_dmg: ratio(0.2), merrymake: ratio(0), crit_dmg: ratio(0.5), crit_rate: ratio(0) },
}));

function run(...steps: Step[]) {
  return runWith(data, ...steps);
}

function build(eidolon: number): PlayerData {
  const result = resolveSkills({ ...template, eidolon });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return { ...data, ...result.value.player };
}

function runWith(player: PlayerData, ...steps: Step[]) {
  return runRoster(player, entities, steps);
}

function runRoster(player: PlayerData, roster: readonly EntityDefinition[], steps: readonly Step[]) {
  const def: BattleDefinition = { id: 'test', version: '1', entities: roster, points: 3, pointLimit: 5,
    profiles: [aeonAhaProfile(player), neutralProfile(members), { id: 'ally', skills: [] }, { id: 'enemy', skills: [] }],
    opening: [...elationOpening(members, 94), ...steps] };
  const runtime = new BattleRuntime(def);
  const state = runtime.advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  return { state, runtime };
}

it('愿力不足、令使目标与速度转换', () => {
  const { state } = run({ kind: 'compute', run(v) {
    expect(profile.skills.find(s => s.id === 'ultimate')!.legal!(v, actor)).toBe(false);
    expect(profile.skills.find(s => s.id === 'skill')!.targets!(v, actor).map(o => o.id)).toEqual(['ally']);
    expect(v.stat(actor, 'elation_dmg')).toBeCloseTo(1.7);
    expect(v.stat('ally', 'merrymake')).toBeCloseTo(0.15);
    return [];
  } });
  expect(state.entities[0]?.counters.wish).toBe(5);
});

it('首次40笑点及参演分别获得愿力，时刻内自身伤害参与累计', () => {
  const { state, runtime } = run({ kind: 'fieldResource', key: punchline, amount: 39 },
    { kind: 'fieldResource', key: punchline, amount: 5 }, instant(members));
  expect(state.entities[0]?.counters.wish).toBe(7);
  expect(runtime.history().filter(e => e.kind === 'damage')).toHaveLength(2);
});

it('升格返还普通时刻，固定时刻不消费', () => {
  const { state } = run({ kind: 'counter', entity: actor, key: 'wish', amount: 3 },
    { kind: 'compute', run(v) {
      const ultimate = profile.skills.find(s => s.id === 'ultimate')!;
      expect(ultimate.legal!(v, actor)).toBe(true);
      return [...ultimate.pay!(v, actor), ...ultimate.plan(v, actor)];
    } }, { kind: 'fieldResource', key: punchline, amount: 39 }, instant(members, 20), instant(members));
  expect(state.fieldResources?.[punchline]).toBe(5);
});

it('友方授盾与治疗共用愿力触发上限，自己授盾不计', () => {
  const shield = (source: string): Step => ({ kind: 'modifier', modifier: {
    id: source + '/shield', key: 'shield', name: '护盾', source, holder: actor, hpShield: 100,
  } });
  expect(run(shield(actor)).state.entities[0]?.counters.wish).toBe(5);
  expect(run(shield('ally')).state.entities[0]?.counters.wish).toBe(6);
  expect(run(shield('ally'), { kind: 'heal', source: 'ally', target: actor, amount: 10 })
    .state.entities[0]?.counters.wish).toBe(6);
});

it('uses the envoy as the indirect attacker and reads its own Certified Banger', () => {
  const { runtime } = run({ kind: 'modifier', modifier: {
    id: 'ally-echo', key: 'elation/echo', name: '好活当赏', source: actor, holder: 'ally', stacks: 13,
  } }, { kind: 'compute', run(v) {
    return profile.skills.find(s => s.id === 'skill')!.plan(v, actor, 'ally');
  } });
  const hit = runtime.history().find(e => e.kind === 'damage' && e.label === '令使附加伤害');
  expect(hit?.detail).toMatchObject({ actor: 'ally', result: { effectivePunchline: 13 } });
});

it('E3/E5 increases the effective attack, envoy and Elation coefficients', () => {
  const e2 = build(2);
  const e3 = build(3);
  const e5 = build(5);
  for (const [key, delta] of [['basic', 1], ['ultimate', 2], ['elation', 1]] as const) {
    expect(e3.skills[key]!.level).toBe(e2.skills[key]!.level! + delta);
  }
  for (const [key, delta] of [['skill', 2], ['talent', 2], ['elation', 1]] as const) {
    expect(e5.skills[key]!.level).toBe(e3.skills[key]!.level! + delta);
  }
  for (const player of [e2, e3, e5]) {
    const basic = runWith(player).runtime;
    basic.submit(basic.advance().window!.id, 'basic');
    basic.submit(basic.advance().window!.id, 'enemy');
    basic.advance();
    const basicHit = basic.history().find(event => event.kind === 'damage')!.detail as ElationDamageTrace;
    expect(basicHit.result.skillMultiplier).toBe(player.skills.basic!.params[0]);
    const envoy = runWith(player, { kind: 'fieldResource', key: punchline, amount: 40 }).runtime;
    envoy.submit(envoy.advance().window!.id, 'skill');
    envoy.submit(envoy.advance().window!.id, 'ally');
    envoy.advance();
    const followUp = envoy.history().find(event => event.kind === 'damage' && event.label === player.skills.skill!.name)!
      .detail as ElationDamageTrace;
    expect(followUp.result.skillMultiplier).toBe(player.skills.skill!.params[1]);
    const attributes = envoy.inspectEntity('ally').attributes;
    expect(attributes.find(attribute => attribute.effective.ref.stat === 'elation_dmg')?.effective.value)
      .toBeCloseTo(0.2 + player.skills.skill!.params[0]!);
    expect(attributes.find(attribute => attribute.effective.ref.stat === 'crit_dmg')?.effective.value)
      .toBeCloseTo(0.5 + player.skills.talent!.params[8]!);
    const ultimate = runWith(player, { kind: 'counter', entity: actor, key: 'wish', amount: 20 }).runtime;
    ultimate.queueUltimate(actor, 'ultimate', ultimate.advance().window!.id);
    ultimate.advance();
    const shots = ultimate.history().filter(event => event.kind === 'damage' && event.label === player.skills.ultimate!.name)
      .map(event => (event.detail as ElationDamageTrace).result.skillMultiplier);
    expect(shots).toEqual([player.skills.ultimate!.params[1], ...Array(5).fill(player.skills.ultimate!.params[3])]);
    const performance = runWith(player, instant(members, 20)).runtime;
    const performanceHit = performance.history().find(event => event.kind === 'damage')!.detail as ElationDamageTrace;
    expect(performanceHit.result.skillMultiplier).toBe(player.skills.elation!.params[0]);
  }
});

it('E4 counts other allies’ points for personal Elation hits and scales the final true damage', () => {
  for (const eidolon of [3, 4, 6]) {
    const player = build(eidolon);
    const { runtime } = runWith(player, ...[actor, 'ally'].map((holder, index): Step => ({ kind: 'modifier', modifier: {
      id: 'echo/' + holder, key: 'elation/echo', name: '好活当赏', source: actor, holder, stacks: index ? 13 : 20,
    } })), instant(members, 20));
    const name = player.skills.elation!.name;
    const hit = runtime.history().find(e => e.kind === 'damage' && e.label === name)!.detail as ElationDamageTrace;
    const final = runtime.history().find(e => e.kind === 'damage' && e.label === name + '·真实伤害')!.detail as DamageTrace;
    expect(hit.result.effectivePunchline).toBe(eidolon >= 4 ? 33 : 20);
    expect(final.result.damage).toBeCloseTo(hit.result.damage * player.skills.elation!.params[1]! * (eidolon >= 4 ? 1.25 : 1));
  }
});

it('E6 opens the enemy debt at 20% for existing and newly spawned targets', () => {
  for (const eidolon of [5, 6]) {
    const { state } = runWith(build(eidolon), { kind: 'spawn', entity: { ...entities[2]!, id: 'new-enemy', slot: 4 } });
    expect(state.modifiers.filter(modifier => modifier.key === 'debt')
      .map(modifier => [modifier.holder, modifier.hpRecoveryBlockedRatio])).toEqual([
      ['enemy', eidolon === 6 ? 0.2 : 0], ['new-enemy', eidolon === 6 ? 0.2 : 0],
    ]);
  }
});

it.each([[1000, 2000], [2000, 1000]] as const)('ordinary phases retain the debt ratio from %i to %i max HP', (oldHp, newHp) => {
  const boss = { ...entities[2]!, phaseHp: [newHp], stats: { ...entities[2]!.stats, hp: white(oldHp) } };
  for (const [eidolon, firstDebt, nextDebt] of [[0, 0.08, 0.08], [0, 0.15, 0.1], [6, 0.32, 0.2]] as const) {
    const { state } = runRoster(build(eidolon), [entities[0]!, entities[1]!, boss], [
      { kind: 'compute', run(view) {
        const debt = view.modifiers.find(modifier => modifier.key === 'debt')!;
        return [{ kind: 'modifier', modifier: { ...debt, hpRecoveryBlockedRatio: firstDebt } }];
      } },
      { kind: 'fixedDamage', source: 'enemy', target: 'enemy', amount: 3000 },
    ]);
    const revived = state.entities.find(entity => entity.definition.id === 'enemy')!;
    expect(revived.phase).toBe(2);
    expect(revived.hp).toBeCloseTo(newHp * (1 - nextDebt));
    expect(state.modifiers.find(modifier => modifier.key === 'debt')?.hpRecoveryBlockedRatio).toBe(nextDebt);
  }
});

it('shared HP damage changes the main debt once and synchronizes the receiver', () => {
  const container = { ...entities[2]!, stats: { ...entities[2]!.stats, hp: white(1000) } };
  const part = { ...container, id: 'part', slot: 4, hpOwner: 'enemy' };
  const { state } = runRoster(build(6), [entities[0]!, entities[1]!, container, part], [
    { kind: 'attack', attack: { actor: 'ally', label: '命中部件', category: 'skill', element: 'fire', trueDamage: true,
      hits: [{ targets: ['part'], flat: 100 }] } },
  ]);
  const debt = state.modifiers.filter(modifier => modifier.key === 'debt');
  expect(debt.map(modifier => modifier.holder)).toEqual(['enemy']);
  expect(debt[0]?.hpRecoveryBlockedRatio).toBeCloseTo(0.225);
  expect(state.entities.find(entity => entity.definition.id === 'part')?.hp)
    .toBe(state.entities.find(entity => entity.definition.id === 'enemy')?.hp);
});

it('E6 grants 100 points and advances only neutral Aha at the completion of the first ultimate', () => {
  for (const eidolon of [5, 6]) {
    const player = build(eidolon);
    const { runtime } = runWith(player, { kind: 'counter', entity: actor, key: 'wish', amount: 20 });
    for (let cast = 0; cast < 2; cast++) {
      const window = runtime.advance().window!;
      runtime.queueUltimate(actor, 'ultimate', window.id);
      expect(runtime.advance().diagnostic).toBeUndefined();
    }
    const history = runtime.history();
    const grants = history.filter(event => event.kind === 'event' && event.label === 'resourceChanged' &&
      (event.detail as Fact).resource?.key === punchline && (event.detail as Fact).amount === 100);
    expect(grants).toHaveLength(eidolon === 6 ? 1 : 0);
    if (eidolon === 6) {
      const atGrant = grants[0]!.sequence;
      expect(history.some(event => event.kind === 'damage' && event.label === player.skills.ultimate!.name && event.sequence < atGrant)).toBe(true);
      expect(history.some(event => event.kind === 'event' && event.label === 'timelineAdjusted' &&
        (event.detail as Fact).target === 'aha' && event.sequence > atGrant)).toBe(true);
    }
  }
});
