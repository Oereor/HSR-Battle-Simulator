import { expect, it } from 'vitest';
import data from '../../src/battle/data/break-moc.json' with { type: 'json' };
import { composeScenario } from '../../src/battle/composition.js';
import { profileRegistry } from '../../src/battle/profiles/allies.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDamageTrace, Step } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
function run(actions: string[], partner = false, fire = true) {
  const party = [1321, ...(partner ? [1310] : [])].map((avatarId, i) => ({
    slot: i + 1, initialEnergy: 0, build: { ...data.players.find(p => p.avatarId === avatarId) as PlayerData, id: 'actor' + i },
  }));
  const scene = composeScenario(profileRegistry, {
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
  const battle = new BattleRuntime({ ...scene, opening: [...scene.opening ?? [], ...steps] });
  const snapshot = continuePostActions(battle);
  expect(snapshot.diagnostic).toBeUndefined();
  const hits = battle.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace);
  return { snapshot, conversions: hits.filter(h => h.kind === 'super-break') };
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
