import { expect, it } from 'vitest';
import scene from '../src/battle/data/acheron-moc.json' with { type: 'json' };
import { mortenaxBladeDefinition as blade } from '../src/battle/profiles/allies/mortenax-blade.js';
import { resolveSkills } from '../src/battle/resolve-skills.js';
import { BattleRuntime } from '../src/battle/runtime.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, Fact, Step } from '../src/battle/types.js';
import type { PlayerData } from '../src/battle/scene-types.js';
import { acceptancePreset, assemble } from '../src/index.js';

const data = scene.players.find(p => p.avatarId === 1507)! as PlayerData;
const owner = data.id;
const white = (value: number) => ({ mode: 'split' as const, convertible: value, converted: 0, white: value });
const zero = { mode: 'split' as const, convertible: 0, converted: 0 };
function unit(id: string, team: 'ally' | 'enemy', slot: number): EntityDefinition {
  return {
    id, profile: id, name: id, level: 80, team, slot, natural: team === 'ally',
    stats: { hp: white(team === 'enemy' ? 500000 : 10000), def: white(1000), spd: white(slot === 1 ? 200 : 100),
      all_dmg: zero, heal_taken: zero, crit_rate: zero, crit_dmg: zero, sp_rate: zero },
  };
}
function fixture(actions: Step[], opening: Step[] = [], energy = 160, otherWarlock = true, rate = 0, eidolon = 0): BattleDefinition {
  const resolved = resolveSkills({ key: owner, avatarId: data.avatarId, form: data.form, promotion: data.promotion,
    level: data.level, eidolon, traces: data.traces, exRankIds: [], relics: [] });
  if (!resolved.ok) throw new Error(JSON.stringify(resolved.diagnostics));
  const player = { ...data, ...resolved.value.player };
  const self = unit(owner, 'ally', 2);
  const members = [{ ...self, stats: { ...self.stats, sp_rate: { ...zero, convertible: rate } }, initialEnergy: energy, energyMax: 160, trackEnergyOverflow: true, path: 'Warlock' },
    { ...unit('other', 'ally', 1), avatarId: 1308, path: otherWarlock ? 'Warlock' : 'Shaman' },
    unit('a', 'enemy', 1), unit('b', 'enemy', 2)];
  return { id: 'blade', version: '1', entities: members, points: 3, pointLimit: 5,
    opening: [...blade.entryParts!({ actor: owner, kind: 'passive' }, player)!.flatMap(p => p.steps), ...opening],
    profiles: [...blade.profiles(player, undefined), ...members.slice(1).map(e => ({
      id: e.id, skills: [{ id: 'go', name: 'go', category: 'basic' as const, plan: () => actions }],
    }))] };
}
const strike = (actor = 'other', targets = ['a', 'b']): Step => ({
  kind: 'attack', attack: { actor, label: '击', category: 'basic', element: 'fire',
    hits: [1, 2, 3].map(() => ({ targets, flat: 10, crit: false })) },
});
const power = (amount: number): Step => ({ kind: 'energy', entity: owner, amount });
const stack = (amount: number): Step => ({ kind: 'counter', entity: owner, key: 'wrath-charge', amount });
const facts = (battle: BattleRuntime) => battle.history().filter(e => e.kind === 'event').map(e => e.detail as Fact);
function run(def: BattleDefinition, queueLater = false) {
  const battle = new BattleRuntime(def);
  battle.queueUltimate(owner, 'ultimate', battle.advance().window!.id);
  let state = battle.advance();
  for (let i = 0; i < 16 && state.window; i++) {
    if (state.window.kind === 'skill' && state.active === owner) break;
    if (queueLater && state.requests.some(r => r.skill === 'extraSkill' && r.stage === 'queued')) {
      battle.queueUltimate(owner, 'enhancedUltimate', state.window.id);
      queueLater = false;
    }
    battle.submit(state.window.id, state.window.options[0]!.id);
    state = battle.advance();
  }
  expect(state.diagnostic).toBeUndefined();
  expect(state.active).toBe(owner);
  return { battle, state, events: facts(battle), self: state.entities.find(e => e.definition.id === owner)! };
}

it('入场最低能量、溢出上限与再次充满净化独立，秘技只施加一次', () => {
  const tech = blade.entryParts!({ actor: owner, kind: 'technique' }, data)!.flatMap(p => p.steps);
  const debuff: Step = { kind: 'modifier', modifier: { id: 'slow', source: 'a', holder: owner, name: 'slow',
    key: 'slow', values: { debuff: 1 } } };
  const battle = new BattleRuntime(fixture([], [...tech, debuff, power(50), power(100)], 80));
  const state = battle.advance();
  expect(state.diagnostic).toBeUndefined();
  expect(facts(battle).filter(e => e.kind === 'energyChanged').map(e => e.amount)).toEqual([40, 40]);
  expect(state.modifiers.some(m => m.id === 'slow')).toBe(false);
  expect(state.modifiers.filter(m => m.values?.taunt === 1)).toHaveLength(2);
  expect(state.modifiers.find(m => m.key === 'ten-directions')?.damageTaken?.reductions).toBeCloseTo(0.9);
  expect(battle.inspectEntity(owner).resources.find(r => r.id === 'overflow-energy')?.value).toBe(80);
});

it('结界逐攻击充能，自身及受击各计一次，多目标多段不重复', () => {
  const { state, self } = run(fixture([strike(), strike(owner), strike('a', [owner])]));
  expect(self.counters['wrath-charge']).toBe(3);
  expect(state.modifiers.filter(m => m.key === 'scorching-fetters')).toHaveLength(2);
  expect(state.modifiers.find(m => m.key === 'wrath-aura' && m.holder === owner)?.values?.ultimateBoost).toBe(0.75);
  expect(state.window?.options.map(o => o.id)).toEqual(['enhancedBasic', 'skill']);
  expect(self.hp).toBeLessThan(8000);
  expect(self.hp).toBeGreaterThan(7985);
});

it.each([true, false])('战技与大招按入队先后执行，先排大招 %s', earlier => {
  const request: Step = { kind: 'enqueue', request: { actor: owner, skill: 'enhancedUltimate', kind: 'ultimate', label: '提前排入' } };
  const def = fixture([power(155), stack(8), ...(earlier ? [request] : []), strike()]);
  const { battle, state, events, self } = run(def, !earlier);
  const casts = events.filter(e => e.kind === 'skillStarted' && e.actor === owner);
  expect(casts.map(e => e.skill)).toEqual(['ultimate', ...(earlier ? ['enhancedUltimate', 'extraSkill'] : ['extraSkill', 'enhancedUltimate'])]);
  expect(casts.find(e => e.skill === 'extraSkill')).toMatchObject({ category: 'skill', context: { actionKind: 'extra' } });
  expect(events.filter(e => e.kind === 'extraTurnStarted')).toHaveLength(1);
  expect(events.filter(e => e.kind === 'extraTurnEnded')).toHaveLength(1);
  expect(events.filter(e => e.kind === 'attackEnded' && e.category === 'followUp')).toHaveLength(1);
  const damage = battle.history().filter(e => e.kind === 'damage' && e.context?.skill === 'extraSkill');
  expect(damage).toHaveLength(6);
  expect((damage[0]!.detail as DamageTrace).result.boost.multiplier).toBeCloseTo(1.5);
  expect(self.counters['wrath-charge']).toBe(2);
  expect(self.hp).toBe(7000);
  expect(self.turns).toBe(1);
  expect(state.points).toBe(3);
  expect(BattleRuntime.replay(def, battle.exportReplay()).history()).toEqual(battle.history());
});

it('同窗追击先于额外回合，待执行期间降至1点生命时不支付费用', () => {
  const { events, self, state } = run(fixture([stack(8), strike(), {
    kind: 'enqueue', request: { actor: 'other', kind: 'followUp', label: '提前消耗',
      steps: [{ kind: 'loseHp', source: 'other', target: owner, amount: 9999, floor: 1 }] },
  }]));
  expect(self.hp).toBe(1);
  expect(self.counters['wrath-charge']).toBe(9);
  expect(events.some(e => e.kind === 'requestCancelled')).toBe(true);
  expect(events.some(e => e.kind === 'extraTurnStarted')).toBe(false);
  expect(state.window?.options.map(o => o.id)).toEqual(['enhancedBasic']);
});

it('致命攻击解除结界、撤销增益与倒计时并恢复生命和最低能量', () => {
  const { state, self, events } = run(fixture([power(-140),
    { kind: 'fixedDamage', source: 'a', target: owner, amount: 20000 }]));
  expect(self.hp).toBe(5000);
  expect(self.energy).toBe(120);
  expect(events.some(e => e.kind === 'entityDied' && e.target === owner)).toBe(false);
  expect(state.modifiers.filter(m => m.key.startsWith('wrath-'))).toHaveLength(0);
  expect(state.entities.filter(e => e.definition.team === 'neutral' && e.hp > 0 && !e.departed)).toHaveLength(0);
  expect(state.window?.options.map(o => o.id)).toEqual(['basic']);
});

it('追击按终结技伤害结算时，万淬心只检查伤害身份', () => {
  const hit: Step = { kind: 'attack', attack: { actor: 'other', label: '合成追击', category: 'followUp',
    damageCategory: 'ultimate', element: 'fire', hits: [{ targets: ['a'], flat: 100, crit: false }] } };
  for (const otherWarlock of [true, false]) {
    const { battle, events } = run(fixture([hit], [], 160, otherWarlock));
    const damage = battle.history().find(e => e.kind === 'damage')!.detail as DamageTrace;
    expect(damage.result.boost.multiplier).toBeCloseTo(otherWarlock ? 2.25 : 1.5);
    expect(events.find(e => e.kind === 'attackEnded')?.category).toBe('followUp');
    expect(events.find(e => e.kind === 'damage')?.category).toBe('ultimate');
  }
});

it('额外战技回能分开记账，溢出充能触发下一次仍按次扣除', () => {
  const { events, self } = run(fixture([power(5), stack(16), strike()]));
  expect(events.filter(e => e.kind === 'energyChanged' && e.gain).map(e => [e.gain!.origin, e.amount]))
    .toEqual([['skill', 5], ['talent', 25], ['skill', 30], ['talent', 25], ['skill', 30]]);
  expect(self.energy).toBe(120);
  expect(self.hp).toBe(6000);
  expect(self.counters['wrath-charge']).toBe(1);
  expect(events.filter(e => e.kind === 'extraTurnStarted')).toHaveLength(2);
});

it('先入队的其他额外回合保留顺序，普通追击先开始且贡献充能', () => {
  const { battle, self } = run(fixture([
    { kind: 'enqueue', request: { actor: 'other', kind: 'extra', label: '另一额外回合', steps: [strike()] } },
    stack(8), strike(),
    { kind: 'enqueue', request: { actor: 'other', kind: 'followUp', label: '普通追击', steps: [strike()] } },
  ]));
  expect(battle.history().filter(e => e.kind === 'requestStarted').slice(-3).map(e => e.label))
    .toEqual(['普通追击', '另一额外回合', '刃下，归葬']);
  expect(self.counters['wrath-charge']).toBe(3);
});

it('倒计时解除结界后保留充能与煞火缠身，不继续给予增益', () => {
  const { battle } = run(fixture([strike()]));
  let state = battle.advance();
  for (let i = 0; i < 16 && state.window && state.modifiers.some(m => m.key === 'boundless-wrath'); i++) {
    battle.submit(state.window.id, state.window.options[0]!.id);
    state = battle.advance();
  }
  expect(state.diagnostic).toBeUndefined();
  expect(state.modifiers.some(m => m.key === 'boundless-wrath' || m.key === 'wrath-aura')).toBe(false);
  expect(state.modifiers.some(m => m.key === 'scorching-fetters')).toBe(true);
  expect(battle.inspectEntity(owner).resources.find(r => r.id === 'wrath-charge')!.value).toBeGreaterThan(1);
});

it('首领转阶段期间保留 9 充能，进入下一阶段后才扣血和施放', () => {
  const def = fixture([stack(8), strike(), { kind: 'fixedDamage', target: 'a', source: 'other', amount: 600000 }]);
  const { events, self, state } = run({ ...def, entities: def.entities.map(unit => unit.id === 'a'
    ? { ...unit, phaseHp: [500000] } : unit) });
  const phase = events.findIndex(e => e.kind === 'phaseStarted');
  const activation = events.findIndex(e => e.kind === 'extraTurnStarted');
  const paid = events.findIndex(e => e.kind === 'resourceChanged' && e.resource?.key === 'wrath-charge' && e.amount === -9);
  expect(phase).toBeGreaterThan(0);
  expect(activation).toBeGreaterThan(phase);
  expect(paid).toBeGreaterThan(activation);
  expect(self.counters['wrath-charge']).toBe(1);
  expect(self.hp).toBe(7000);
  expect(state.entities.find(e => e.definition.id === 'a')?.hp).toBeLessThan(500000);
});

it('清波时保留未支付的充能，下一波重新选择有效目标', () => {
  const def = fixture([stack(8), strike(),
    { kind: 'fixedDamage', target: 'a', source: 'other', amount: 600000 },
    { kind: 'fixedDamage', target: 'b', source: 'other', amount: 600000 }]);
  const next = { ...unit('c', 'enemy', 1), profile: 'a' };
  const { events, self } = run({ ...def, nextWaves: [{ entities: [next] }],
    profiles: def.profiles.map(p => p.id !== 'other' ? p : { ...p, skills: p.skills.map(s => ({
      ...s, plan: (v, a, t) => v.wave === 1 ? s.plan(v, a, t) : [],
    })) }) });
  expect(events.findIndex(e => e.kind === 'extraTurnStarted')).toBeGreaterThan(events.findIndex(e => e.kind === 'waveStarted'));
  expect(events.filter(e => e.kind === 'extraTurnStarted')).toHaveLength(1);
  expect(events.find(e => e.kind === 'attackEnded' && e.category === 'followUp')?.targets).toEqual(['c']);
  expect(self.hp).toBe(7000);
});

it('额外战技结束后由普通追击响应，父自然回合只结算一次', () => {
  const def = fixture([stack(8), strike()]);
  const { battle, events, self } = run({ ...def, fieldListeners: [{
    kind: 'attackEnded', run: e => e.actor === owner && e.category === 'followUp' ? [{
      kind: 'enqueue', request: { actor: 'other', kind: 'followUp', label: '反应追击', steps: [strike()] },
    }] : [],
  }] });
  expect(battle.history().filter(e => e.kind === 'requestStarted').slice(-2).map(e => e.label))
    .toEqual(['刃下，归葬', '反应追击']);
  expect(events.filter(e => e.kind === 'turnEnded' && e.actor === 'other')).toHaveLength(1);
  expect(self.counters['wrath-charge']).toBe(2);
});

it.each([0, 1, 2, 4, 6])('E%i 的触发阈值、结界抗性、倒计时与全伤加成独立', eidolon => {
  const { battle, events, state } = run(fixture([stack(6), strike()], [], 160, true, 0, eidolon));
  const paid = events.find(event => event.kind === 'resourceChanged' && event.resource?.key === 'wrath-charge' && (event.amount ?? 0) < 0);
  expect(paid?.amount).toBe(eidolon >= 2 ? -7 : undefined);
  expect(state.modifiers.find(m => m.key === 'wrath-resistance')?.damageTaken?.resistanceReduction)
    .toBe(eidolon >= 1 ? 0.2 : undefined);
  expect(events.filter(event => event.kind === 'timelineAdjusted' && event.target?.startsWith(owner + '/countdown/')))
    .toHaveLength(eidolon >= 2 ? 1 : 0);
  const damage = battle.history().find(entry => entry.kind === 'damage')!.detail as DamageTrace;
  expect(damage.result.boost.multiplier).toBeCloseTo(eidolon >= 4 ? 2 : 1.5);
  const extraDamage = battle.history().find(entry => entry.kind === 'damage' && entry.context?.skill === 'extraSkill');
  if (eidolon >= 2) {
    const detail = extraDamage!.detail as DamageTrace;
    expect(detail.result.boost.multiplier).toBeCloseTo((eidolon >= 4 ? 2 : 1.5) + 0.75);
  }
});

it.each([0, 2, 6])('E%i 对敌终结技附加追击资格，保留终结技施放与原始攻击类别', eidolon => {
  const def = fixture([], [], 160, true, 0, eidolon);
  const other = def.entities.find(entity => entity.id === 'other')!;
  const strikeUltimate: Step = { kind: 'attack', attack: { actor: 'other', label: '终结技出伤',
    category: 'ultimate', element: 'fire', hits: [{ targets: ['a'], flat: 100, crit: false }] } };
  const runtime = new BattleRuntime({
    ...def,
    entities: def.entities.map(entity => entity === other ? { ...entity, energyMax: 10, initialEnergy: 10 } : entity),
    profiles: def.profiles.map(profile => profile.id !== 'other' ? profile : {
      ...profile,
      skills: [...profile.skills, { id: 'testUltimate', name: '对敌终结技', category: 'ultimate', energyCost: 10,
        targets: () => [{ id: 'a', label: 'a' }], plan: () => [strikeUltimate] }],
    }),
  });
  let state = runtime.advance();
  runtime.queueUltimate('other', 'testUltimate', state.window!.id);
  for (let i = 0; i < 8; i++) {
    state = runtime.advance();
    if (facts(runtime).some(event => event.kind === 'skillEnded' && event.skill === 'testUltimate')) break;
    if (state.window) runtime.submit(state.window.id, state.window.options[0]!.id);
  }
  const events = facts(runtime).filter(event => event.actor === 'other');
  expect(events.find(event => event.kind === 'skillStarted')).toMatchObject({
    skill: 'testUltimate', category: 'ultimate', context: { actionKind: 'ultimate' },
  });
  expect(events.find(event => event.kind === 'skillStarted')?.categoryAliases).toBeUndefined();
  for (const kind of ['attackEnded', 'damage'] as const) {
    const event = events.find(event => event.kind === kind)!;
    expect(event.category).toBe('ultimate');
    expect(event.categoryAliases).toEqual(eidolon >= 2 ? ['followUp'] : undefined);
  }
  const hit = runtime.history().find(entry => entry.kind === 'damage')!.detail as DamageTrace;
  expect(hit.result.boost.multiplier).toBeCloseTo(eidolon >= 2 ? 1.75 : 1);
});

it('E6 同回合多段实际扣血只充能一次，下一回合可重新触发', () => {
  const pay: Step = { kind: 'loseHp', source: owner, target: owner, amount: 100, floor: 1 };
  const { battle, events } = run(fixture([pay, pay], [], 160, true, 0, 6));
  const chargeGains = (all: readonly Fact[]) => all.filter(event => event.kind === 'resourceChanged' &&
    event.resource?.key === 'wrath-charge' && event.amount === 1);
  expect(chargeGains(events)).toHaveLength(1);
  for (let i = 0; i < 12 && chargeGains(facts(battle)).length < 2; i++) {
    const state = battle.advance();
    if (state.window) battle.submit(state.window.id, state.window.options[0]!.id);
  }
  expect(chargeGains(facts(battle))).toHaveLength(2);
});

it('每档用正式队伍装配并消费星魂增级后的技能 ID', () => {
  const { configuration } = acceptancePreset('acheron-moc');
  const member = configuration.party.find(member => member.build.avatarId === 1507)!;
  for (const eidolon of [0, 1, 2, 3, 4, 5, 6]) {
    const build = { ...member.build, eidolon };
    const result = assemble({ ...configuration, party: configuration.party.map(entry => entry === member ? { ...entry, build } : entry) });
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    const skills = resolveSkills(build);
    if (!skills.ok) throw new Error(JSON.stringify(skills.diagnostics));
    for (const row of skills.value.levels) {
      const delta = [150703, 150704, 150714].includes(row.skillId) && eidolon >= 3 ? 2
        : row.skillId === 150702 && eidolon >= 5 ? 2
        : [150701, 150708].includes(row.skillId) && eidolon >= 5 ? 1 : 0;
      expect(row.effective).toBe(row.raw + delta);
    }
  }
});

it.each([[0, 0], [37, 0.25], [80, 0.5]] as const)('首大储能 %i、效率加成 %f，拒绝提前强化大招', (stock, rate) => {
  const base = 5 * (1 + rate);
  const def = fixture([power(160 - base - stock + 12)], stock ? [power(stock)] : [], 160, true, rate);
  const battle = new BattleRuntime(def);
  const first = battle.advance();
  expect(battle.ultimateOptions().map(o => o.skill)).toEqual(['ultimate']);
  battle.queueUltimate(owner, 'ultimate', first.window!.id);
  const after = battle.advance();
  const changes = () => facts(battle).filter(e => e.kind === 'energyChanged' && e.target === owner).map(e => e.amount);
  expect(changes()).toEqual([-160, base, ...(stock ? [stock] : [])]);
  expect(after.entities.find(e => e.definition.id === owner)?.energy).toBe(base + stock);
  expect(battle.inspectEntity(owner).resources.find(r => r.id === 'overflow-energy')?.value).toBe(0);
  expect(battle.ultimateOptions()).toEqual([]);
  const before = [battle.exportReplay(), battle.history()];
  expect(() => battle.queueUltimate(owner, 'enhancedUltimate', after.window!.id)).toThrow(/不能排入/);
  expect([battle.exportReplay(), battle.history()]).toEqual(before);
  expect(battle.snapshot()).toEqual(after);
  let s = after;
  for (let i = 0; i < 6 && !battle.ultimateOptions().length; i++) {
    battle.submit(s.window!.id, s.window!.options[0]!.id);
    s = battle.advance();
  }
  expect(battle.ultimateOptions().map(o => o.skill)).toEqual(['enhancedUltimate']);
  battle.queueUltimate(owner, 'enhancedUltimate', s.window!.id);
  for (let i = 0; i < 8 && changes().at(-1) !== 12; i++) {
    s = battle.advance();
    if (s.window?.kind === 'postAction') battle.submit(s.window.id, 'continue');
  }
  expect(changes().slice(-3)).toEqual([-160, base, 12]);
  expect(battle.inspectEntity(owner).resources.find(r => r.id === 'overflow-energy')?.value).toBe(0);
});
