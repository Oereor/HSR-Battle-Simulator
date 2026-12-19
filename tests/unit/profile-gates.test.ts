import { expect, it } from 'vitest';
import { BattleRuntime, composePlayerScenario, type NormalizedCharacterBuild } from '../../src/index.js';
import skills from '../../src/battle/data/player-skills.json' with { type: 'json' };
import type { Step } from '../../src/battle/types.js';

const forms = skills.forms as Record<string, {
  id: string, skills: { point?: string }[], servant?: { skills: { point?: string }[] },
}>;
function beginner(avatarId: number): NormalizedCharacterBuild {
  const key = Object.keys(forms).find(key => key.startsWith(avatarId + '/'))!;
  const row = forms[key]!;
  const points = new Set([...row.skills, ...row.servant?.skills ?? []].flatMap(s => s.point ? [s.point] : []));
  return {
    key: row.id, avatarId, form: Number(key.split('/')[1]), level: 1, promotion: 0, eidolon: 0, exRankIds: [],
    traces: [...points].map(pointId => ({ pointId, rawLevel: 1 })), relics: [],
  };
}

function scenario(...builds: NormalizedCharacterBuild[]) {
  const result = composePlayerScenario(builds.map((build, i) => ({ slot: i + 1, build })), {
    id: 'gate', version: '1', worldLevel: 0, pointLimit: 5, points: 3,
    enemies: [{ id: 'target', name: 'target', team: 'enemy', slot: 1, level: 1, profile: 'target', natural: false,
      stats: { def: { mode: 'split', white: 100, convertible: 100, converted: 0 }, hp: { mode: 'total', effective: 100000 }, spd: { mode: 'total', effective: 10 } } }],
    enemyProfiles: [{ id: 'target', skills: [] }],
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

it.each(Object.keys(forms))('E0、无额外星魂、无选修行迹、裸装的 %s 可独立进入首个窗口', key => {
  const input = beginner(Number(key.split('/')[0]));
  const state = new BattleRuntime(scenario(input)).advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  const locked = ['1506101', 'pearl/resistance', 'pearl/aura', 'pearl/def', 'aha-speed', 'aha-rank1',
    'evernight-rank-2-crit', 'evernight-trace-crit', 'harmony-share', 'harmony-charge', 'soft-thunder'];
  expect(state.modifiers.filter(m => locked.includes(m.key))).toEqual([]);
});

it.each([true, false])('真珠 1503102 解锁状态 %s 与好活当赏层数共同控制全队效果抵抗', enabled => {
  const pearl = beginner(1503);
  const ally = beginner(8006);
  const definition = scenario({
    ...pearl, level: 60, promotion: 4,
    traces: enabled ? [...pearl.traces, { pointId: '1503102', rawLevel: 1 }] : pearl.traces,
  }, ally);
  const snapshots: number[][] = [];
  const check: Step = { kind: 'compute', run(v) {
    snapshots.push([pearl.key, ally.key].map(id => v.stat(id, 'effect_res')));
    return [];
  } };
  const points = (id: string, stacks: number): Step => ({ kind: 'modifier', modifier: {
    id, key: 'elation/echo', holder: pearl.key, source: 'aha', name: '好活当赏', stacks,
  } });
  const state = new BattleRuntime({ ...definition, opening: [
    ...definition.opening, points('elation/echo/pearl/permanent', 0),
    check, points('one', 5), check, points('two', 7), check, points('one', 0), check,
    { kind: 'removeModifier', id: 'two', reason: 'completed' }, check,
  ] }).advance();
  expect(state.status, state.diagnostic).toBe('waiting');
  const base = snapshots[0]!;
  const active = base.map(n => n + (enabled ? 0.5 : 0));
  expect(snapshots).toEqual([base, active, active, active, base]);
});
