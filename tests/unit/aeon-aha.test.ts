import { expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { aeonAhaProfile } from '../../src/battle/profiles/allies/aeon-aha.js';
import { elationOpening, instant, neutralProfile, punchline } from '../../src/battle/profiles/elation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, EntityDefinition, Step } from '../../src/battle/types.js';

const data = scene.players.find(p => p.avatarId === 1511)! as PlayerData;
const profile = aeonAhaProfile(data);
const actor = data.id;
const members = [{ actor, priority: 0, last: true, skill: 'elation' }];
const white = (n: number) => ({ mode: 'split' as const, white: n, convertible: n, converted: 0 });
const ratio = (convertible: number) => ({ mode: 'split' as const, convertible, converted: 0 });
const entities = [actor, 'ally', 'enemy'].map((id, i): EntityDefinition => ({
  id, profile: id, slot: i + 1, name: id, team: i === 2 ? 'enemy' : 'ally', level: 80,
  path: i === 0 ? 'Elation' : '', stats: { hp: white(1000000), def: white(1000), spd: white(i ? 90 : 160),
    elation_dmg: ratio(0.2), merrymake: ratio(0), crit_dmg: ratio(0.5), crit_rate: ratio(0) },
}));

function run(...steps: Step[]) {
  const def: BattleDefinition = { id: 'test', version: '1', entities, points: 3, pointLimit: 5,
    profiles: [profile, neutralProfile(members), { id: 'ally', skills: [] }, { id: 'enemy', skills: [] }],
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
