import { expect, it } from 'vitest';
import data from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { fireflyDefinition } from '../../src/battle/profiles/allies/firefly.js';
import { composeBuild, ProfileRegistry } from '../../src/battle/composition.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { acceptancePreset, assemble } from '../../src/index.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const owner = 'pilot';
const build = { ...data.players[0] as PlayerData, id: owner };
const registry = new ProfileRegistry([fireflyDefinition]);

function scenario(energy = 0, count = 1, toughness = 60, eidolon = build.eidolon, firstHp = 1e7, phaseHp?: number,
  initial: Step[] = []) {
  const skills = resolveSkills({ key: owner, avatarId: build.avatarId, form: build.form, level: build.level,
    promotion: build.promotion, eidolon, exRankIds: [], traces: build.traces, relics: [] });
  if (!skills.ok) throw new Error(JSON.stringify(skills.diagnostics));
  const player = { ...build, ...skills.value.player, id: owner };
  const { entity, profiles, opening } = composeBuild(registry, { build: player, slot: 1, initialEnergy: energy });
  const enemies = Array.from({ length: count }, (_, i): EntityDefinition => ({
    id: 'enemy' + i, team: 'enemy', name: '靶', level: 80, profile: 'enemy', natural: false, slot: i + 1,
    ...(i === 0 && phaseHp !== undefined ? { phaseHp: [phaseHp] } : {}),
    toughness, stats: { hp: { mode: 'total', effective: i === 0 ? firstHp : 1e7 }, def: { mode: 'split', white: 1000, convertible: 1000, converted: 0 },
      spd: { mode: 'total', effective: 100 } },
  }));
  return new BattleRuntime({ id: 'pilot', version: '1', points: 3, pointLimit: 5,
    entities: [entity, ...enemies], profiles: [{ ...profiles[0]!, behaviors: [] }, profiles[1]!, { id: 'enemy', skills: [] }],
    opening: [...opening({ actor: owner, kind: 'passive' }), ...initial] });
}

function select(b: BattleRuntime, option: string) {
  const s = continuePostActions(b);
  expect(s.window?.options.map(o => o.id), s.diagnostic).toContain(option);
  b.submit(s.window!.id, option);
}
const hits = (b: BattleRuntime) => b.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
const facts = (b: BattleRuntime) => b.history().filter(entry => entry.kind === 'event').map(entry => entry.detail as Fact);

it('单人流萤开场补能，普通战技扣血回能，下一次行动提前', () => {
  const b = scenario();
  const first = b.advance();
  expect(first.entities[0]?.energy).toBe(120);
  select(b, 'skill');
  select(b, 'enemy0');
  const next = continuePostActions(b);
  expect(next.entities[0]?.energy).toBe(240);
  expect(next.entities[0]?.hp).toBeCloseTo(first.entities[0]!.hp * 0.6);
  expect(next.points).toBe(2);
  expect(next.av).toBeCloseTo(first.av * 1.75);
  expect(hits(b).map(h => h.kind)).toEqual(['regular', 'regular']);
  expect(next.entities[1]?.toughness).toBe(60);
});

it('强化战技给主邻三体植入火弱点，独立结算五段、E1 和超击破', () => {
  const b = scenario(240, 3, 15);
  b.queueUltimate(owner, 'ultimate');
  select(b, 'enhancedSkill');
  select(b, 'enemy1');
  const s = continuePostActions(b);
  expect(s.points).toBe(3);
  expect(s.modifiers.filter(m => m.implant === 'fire')).toHaveLength(3);
  const damage = hits(b);
  expect(damage.filter(h => h.kind === 'regular')).toHaveLength(15);
  expect(damage.filter(h => h.kind === 'break')).toHaveLength(3);
  const conversions = damage.filter(h => h.kind === 'super-break');
  expect(conversions).toHaveLength(3);
  for (const h of conversions) {
    expect(h.result.defense.ignore).toBeCloseTo(0.15);
    expect(h.result.vulnerability.multiplier).toBeCloseTo(1.2);
    expect(h.result.conversionMultiplier).toBe(1.5);
    expect(h.result.eligibleToughnessReduction).toBeCloseTo(h.target === 'enemy1' ? 114.75 : 47.25);
  }
  expect(s.entities[0]?.counters['combustion-delays']).toBe(3);
  expect(s.queue.find(q => q.entity.startsWith('pilot/countdown/'))?.effectiveSpeed).toBe(70);
});

it('倒计时到点解除强化，强化普攻不自带旧版无视弱点', () => {
  const b = scenario(240);
  b.queueUltimate(owner, 'ultimate');
  for (let i = 0; i < 4; i++) { select(b, 'enhancedBasic'); select(b, 'enemy0'); }
  const s = continuePostActions(b);
  expect(s.window?.options.map(o => o.id)).toContain('skill');
  expect(s.entities[1]?.toughness).toBe(60);
  expect(s.queue.some(q => q.entity.startsWith('pilot/countdown/'))).toBe(false);
});

it('完全燃烧前后保留可转化攻击力与攻击期间的效率边界', () => {
  const b = scenario(240);
  b.queueUltimate(owner, 'ultimate');
  const opening = continuePostActions(b);
  expect(opening.av).toBe(0);
  const bonus = Math.floor((build.stats.atk! - 1800) / 10) * 0.007999999;
  expect(b.inspect(owner).find(stat => stat.effective.ref.stat === 'break_dmg')?.effective.value).toBeCloseTo(build.stats.break_dmg! + bonus + 0.25);
  select(b, 'enhancedSkill');
  select(b, 'enemy0');
  const snapshot = continuePostActions(b);
  expect(snapshot.modifiers.filter(m => m.key === 'combustion-skill')).toHaveLength(0);
  expect(snapshot.entities[0]?.energy).toBe(5);
});

it.each([1, 2, 6])('E%i 真实击破和同次多目标共用额外回合资格，额外回合内不递归', eidolon => {
  const b = scenario(240, 4, 8, eidolon);
  b.queueUltimate(owner, 'ultimate');
  select(b, 'enhancedSkill');
  select(b, 'enemy1');
  const first = continuePostActions(b);
  const queued = () => facts(b).filter(event => event.kind === 'extraTurnStarted');
  expect(facts(b).filter(event => event.kind === 'toughnessBroken' && event.breakLayer === 'normal')).toHaveLength(3);
  expect(first.window?.options.map(option => option.id)).toContain('enhancedSkill');
  select(b, 'enhancedSkill');
  select(b, 'enemy3');
  const second = continuePostActions(b);
  expect(second.diagnostic).toBeUndefined();
  expect(facts(b).filter(event => event.kind === 'toughnessBroken' && event.breakLayer === 'normal')).toHaveLength(4);
  expect(queued()).toHaveLength(eidolon >= 2 ? 1 : 0);
  if (eidolon >= 2) {
    const actions = facts(b).filter(event => event.kind === 'skillStarted' && event.skill === 'enhancedSkill');
    expect(actions[1]?.context?.actionKind).toBe('extra');
  }
});

it.each([undefined, 1e7])('E2 在击败和阶段耗尽后分别获得追加回合（后续血条 %s）', phaseHp => {
  const b = scenario(240, 2, 60, 2, 1, phaseHp);
  b.queueUltimate(owner, 'ultimate');
  select(b, 'enhancedSkill');
  select(b, 'enemy0');
  expect(continuePostActions(b).diagnostic).toBeUndefined();
  select(b, 'enhancedSkill');
  select(b, 'enemy1');
  const state = continuePostActions(b);
  expect(state.diagnostic).toBeUndefined();
  const events = facts(b);
  const terminal = events.findIndex(event => event.target === 'enemy0' &&
    event.kind === (phaseHp === undefined ? 'entityDied' : 'phaseStarted'));
  expect(terminal).toBeGreaterThan(0);
  expect(events.findIndex(event => event.kind === 'extraTurnStarted')).toBeGreaterThan(terminal);
});

it.each([1, 2, 6])('E%i 单独耗尽虚韧性时按星魂门控额外回合', eidolon => {
  const b = scenario(240, 1, 60, eidolon, 1e7, undefined, [
    { kind: 'depleteToughness', entity: 'enemy0', source: owner },
    { kind: 'extraToughness', entity: 'enemy0', layer: { remaining: 10, maximum: 10, source: owner,
      overflow: 'carry', recovery: 'restore', onBreak: 'standard' } },
  ]);
  b.queueUltimate(owner, 'ultimate');
  select(b, 'enhancedSkill');
  select(b, 'enemy0');
  expect(continuePostActions(b).diagnostic).toBeUndefined();
  expect(facts(b).filter(event => event.kind === 'toughnessBroken').map(event => event.breakLayer)).toEqual(['extra']);
  expect(facts(b).filter(event => event.kind === 'entityDied')).toHaveLength(0);
  if (eidolon >= 2) {
    select(b, 'enhancedBasic');
    select(b, 'enemy0');
    expect(continuePostActions(b).diagnostic).toBeUndefined();
  }
  expect(facts(b).filter(event => event.kind === 'extraTurnStarted')).toHaveLength(eidolon >= 2 ? 1 : 0);
});

it('正式装配接受加强流萤 E0–E6 及增强形态技能的有效等级', () => {
  const { configuration } = acceptancePreset('break-moc');
  const member = configuration.party.find(member => member.build.avatarId === 1310)!;
  for (const eidolon of [0, 1, 2, 3, 4, 5, 6]) {
    const build = { ...member.build, eidolon };
    const result = assemble({ ...configuration, party: configuration.party.map(entry => entry === member ? { ...entry, build } : entry) });
    expect(result.ok, JSON.stringify(result.diagnostics)).toBe(true);
    const skills = resolveSkills(build);
    if (!skills.ok) throw new Error(JSON.stringify(skills.diagnostics));
    for (const row of skills.value.levels) {
      const delta = [1131002, 1131009].includes(row.skillId) && eidolon >= 3 ? 2
        : [1131001, 1131008].includes(row.skillId) && eidolon >= 3 ? 1
        : [1131003, 1131004].includes(row.skillId) && eidolon >= 5 ? 2 : 0;
      expect(row.effective).toBe(row.raw + delta);
    }
  }
});

it.each([3, 4, 5, 6])('E%i 完全燃烧属性与强化攻击削韧、火穿各自门控', eidolon => {
  const b = scenario(240, 1, 1000, eidolon);
  const initial = b.inspect(owner).find(stat => stat.effective.ref.stat === 'effect_res')!.effective.value;
  b.queueUltimate(owner, 'ultimate');
  select(b, 'enhancedSkill');
  select(b, 'enemy0');
  expect(continuePostActions(b).diagnostic).toBeUndefined();
  const resistance = b.inspect(owner).find(stat => stat.effective.ref.stat === 'effect_res')!.effective.value;
  const expectedTalent = eidolon >= 5 ? 0.34 : 0.3;
  expect(resistance - initial).toBeCloseTo(expectedTalent + (eidolon >= 4 ? 0.5 : 0));
  const regular = hits(b).filter(entry => entry.kind === 'regular');
  expect(regular[0]?.result.resistance.penetration).toBe(eidolon >= 6 ? 0.2 : 0);
  const sum = regular.reduce((amount, entry) => amount + entry.toughness.applied, 0);
  expect(sum).toBeCloseTo(eidolon >= 6 ? 180 : 135);
});
