import { expect, it } from 'vitest';
import data from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { composeScenario, ProfileRegistry } from '../../src/battle/composition.js';
import { profileRegistry } from '../../src/battle/profiles/allies.js';
import { dahliaDefinition } from '../../src/battle/profiles/allies/dahlia.js';
import { fireflyDefinition } from '../../src/battle/profiles/allies/firefly.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDamageTrace, Fact, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
function run(actions: string[], partner = false, fire = true, eidolon = 0, initial: Step[] = []) {
  const party = [1321, ...(partner ? [1310] : [])].map((avatarId, i) => {
    const base = data.players.find(p => p.avatarId === avatarId) as PlayerData;
    if (eidolon === 0) return { slot: i + 1, initialEnergy: 0, build: { ...base, id: 'actor' + i } };
    const skills = resolveSkills({ key: base.id, avatarId, form: base.form, level: base.level,
      promotion: base.promotion, eidolon: avatarId === 1321 ? eidolon : base.eidolon,
      traces: base.traces, exRankIds: [], relics: [] });
    if (!skills.ok) throw new Error(JSON.stringify(skills.diagnostics));
    return { slot: i + 1, initialEnergy: 0, build: { ...base, ...skills.value.player, id: 'actor' + i } };
  });
  const registry = eidolon > 0 ? new ProfileRegistry([dahliaDefinition, fireflyDefinition])
    : profileRegistry;
  const scene = composeScenario(registry, {
    id: 'test', version: '1', party, points: 3, pointLimit: 5,
    enemies: [{ id: 'foe', profile: 'foe', name: '敌方', team: 'enemy', slot: 1, level: 95, natural: false,
      toughness: 1000, weaknesses: fire ? ['fire'] : [], stats: { hp: white(1e8), def: white(1000), spd: white(100) } }],
    enemyProfiles: [{ id: 'foe', skills: [] }],
  });
  const steps = actions.map((id): Step => {
    if (id === 'partner') return { kind: 'attack', attack: { actor: 'actor1', category: 'skill', element: 'fire',
      label: '合成攻击', hits: [{ targets: ['foe'], toughness: 30, flat: 10, crit: false }] } };
    const skill = scene.profiles.find(p => p.id === 'actor0')!.skills.find(s => s.id === id)!;
    return { kind: 'skillUse', use: { actor: 'actor0', skill: id, category: skill.category,
      execute: view => skill.plan(view, 'actor0', 'foe') } };
  });
  const battle = new BattleRuntime({ ...scene, opening: [...scene.opening ?? [], ...initial, ...steps] });
  const snapshot = continuePostActions(battle);
  expect(snapshot.diagnostic).toBeUndefined();
  const hits = battle.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
  const events = battle.history().filter(e => e.kind === 'event').map(e => e.detail as Fact);
  return { battle, snapshot, hits, events, conversions: hits.filter(h => h.kind === 'super-break') };
}

it('独立共舞者在战技伤害前开结界，未开结界或弱点不符时不转化', () => {
  expect(run(['basic']).conversions).toHaveLength(0);
  expect(run(['skill'], false, false).conversions).toHaveLength(0);
  expect(run(['skill']).conversions).toMatchObject([{ provider: 'actor0', conversion: 'dahlia-dancer',
    records: [{ potential: 45, brokenBefore: false }] }]);
});

it('败谢植入火弱点，固定削韧独立于效率且只进入同次攻击', () => {
  expect(run(['skill', 'ultimate', 'basic'], false, false).conversions.map(c =>
    c.records.map(r => [r.potential, r.fixed]))).toEqual([[[90, false], [60, true]], [[45, false]]]);
});

it('队友连续两次攻击仅触发一次追加，逐段与整次独立结算', () => {
  const { conversions } = run(['skill', 'partner', 'partner'], true);
  expect(conversions.filter(c => c.actor === 'actor1')).toHaveLength(2);
  expect(conversions.filter(c => c.scope === 'hit').map(c => c.records[0]?.potential)).toEqual(Array(5).fill(13.5));
  expect(conversions.filter(c => c.scope === 'attack' && c.records.length === 5)).toHaveLength(1);
});

it.each([0, 1, 6])('E%i 共舞者同目标固定削韧只结算一次，保留各击破来源', eidolon => {
  const { conversions } = run(['skill', 'basic'], false, true, eidolon);
  const multiplier = eidolon >= 5 ? 1.06 : eidolon >= 1 ? 1 : 0.6;
  expect(conversions.map(c => c.result.conversionMultiplier)).toEqual(Array(2).fill(multiplier));
  expect(conversions.flatMap(c => c.records.filter(r => r.fixed).map(r => r.potential)))
    .toEqual(eidolon >= 1 ? [250] : []);
});

it('E1 额外削韧命中虚韧性并保留破韧层语义', () => {
  const { events, conversions } = run(['skill'], false, false, 1, [
    { kind: 'depleteToughness', entity: 'foe', source: 'actor0' },
    { kind: 'extraToughness', entity: 'foe', layer: { source: 'actor0', maximum: 260, remaining: 260, overflow: 'carry',
      recovery: 'restore', onBreak: 'standard' } },
  ]);
  const fixed = conversions.flatMap(c => c.records.filter(r => r.fixed));
  expect(fixed).toMatchObject([{ extraApplied: 215, applied: 0, potential: 250 }]);
  expect(events.filter(event => event.kind === 'toughnessBroken').map(event => event.breakLayer)).toEqual(['extra']);
});

it.each([1, 2, 6])('E%i 入场败谢取得完整寿命且独立附加减抗', eidolon => {
  const { snapshot, hits } = run(['basic'], false, false, eidolon);
  const wither = snapshot.modifiers.find(m => m.key === 'wither');
  expect(wither?.lifetime?.turns).toBe(eidolon >= 2 ? 3 : undefined);
  const regular = hits.find(h => h.kind === 'regular')!;
  expect(regular.result.resistance.reduction).toBeCloseTo(eidolon >= 2 ? 0.2 : 0);
});

it.each([3, 4, 6])('E%i 追击弹射、易伤、共舞者行动提前各自门控', eidolon => {
  const { battle, snapshot, hits, events } = run(['skill', 'partner'], true, true, eidolon);
  expect(hits.filter(h => h.kind === 'regular' && h.actor === 'actor0')).toHaveLength(eidolon >= 4 ? 11 : 6);
  expect(snapshot.modifiers.find(m => m.key === 'dahlia-follow-up-vulnerability')?.damageTaken?.vulnerabilities)
    .toBe(eidolon >= 4 ? 0.12 : undefined);
  const breakEffect = battle.inspect('actor1').find(entry => entry.effective.ref.stat === 'break_dmg')!.effective;
  const fromDancer = breakEffect.contributions.find(entry => entry.source.effectId === 'dahlia-dancer');
  expect(fromDancer?.kind === 'resolved' ? fromDancer.value : undefined).toBe(eidolon >= 6 ? 1.5 : undefined);
  expect(events.filter(event => event.kind === 'timelineAdjusted').map(event => event.target))
    .toEqual(eidolon >= 6 ? ['actor0', 'actor1'] : []);
});
