import { expect, it } from 'vitest';
import { BattleRuntime, composePlayerScenario, resolveCharacter, type NormalizedCharacterBuild, type Result } from '../../src/index.js';
import catalog from '../../src/battle/data/player-skills.json' with { type: 'json' };
import phaseSixFour from '../../src/battle/data/player-phase-six-four.json' with { type: 'json' };
import { characterDefinitions } from '../../src/battle/profiles/character-definitions.js';
import type { Fact } from '../../src/battle/types.js';

interface Skill { id: number; key: string; point?: string; levels: { level: number; params: number[] }[] }
interface Form {
  id: string;
  traces: Record<string, { requires: number[] }[]>;
  ranks: { delta: Record<string, number> }[];
  skills: Skill[];
  servant?: { skills: Skill[] };
}
const forms = { ...catalog.forms, ...phaseSixFour.forms } as Record<string, Form>;

function unwrap<T>(result: Result<T>) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

function maximum(avatarId: number, form: number, disabled?: string): NormalizedCharacterBuild {
  const entry = forms[`${avatarId}/${form}`]!;
  function unlocked(id: string): boolean {
    return id !== disabled && entry.traces[id]![0]!.requires.every(parent => unlocked(String(parent)));
  }
  const traces = Object.entries(entry.traces).map(([pointId, rows]) =>
    ({ pointId, rawLevel: unlocked(pointId) ? rows.length : 0 }));
  return { avatarId, form, key: entry.id, level: 80, promotion: 6, eidolon: 6, traces,
    exRankIds: avatarId === 1308 ? [130801] : [], relics: [] };
}

it.each(characterDefinitions)('selects the capped $avatarId/$form skill rows on both sides of E3 and E5', ({ avatarId, form }) => {
  const input = maximum(avatarId, form);
  const entry = forms[`${avatarId}/${form}`]!;
  for (const eidolon of [2, 3, 4, 5]) {
    const resolved = unwrap(resolveCharacter({ ...input, eidolon }, 6));
    for (const [series, skills] of [[entry.skills, resolved.player.skills],
      [entry.servant?.skills ?? [], resolved.servant?.skills]] as const) {
      for (const skill of series) {
        const raw = skill.point ? entry.traces[skill.point]!.length : 1;
        const delta = (eidolon >= 3 ? entry.ranks[2]!.delta[skill.id] ?? 0 : 0)
          + (eidolon >= 5 ? entry.ranks[4]!.delta[skill.id] ?? 0 : 0);
        expect(skills?.[skill.key], `E${eidolon} #${skill.id}`).toEqual(skill.levels[raw + delta - 1]);
      }
    }
  }
});

it.each(characterDefinitions)('executes an E6 action for $avatarId/$form with each combat trace disabled', ({ avatarId, form }) => {
  const full = maximum(avatarId, form);
  const points = full.traces.map(t => t.pointId).filter(id => /10[123]$/.test(id));
  expect(points).toHaveLength(3);
  const stat = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
  for (const disabled of points) {
    const build = maximum(avatarId, form, disabled);
    const resolved = unwrap(resolveCharacter(build, 6));
    expect(resolved.player.traceParameters[disabled]).toBeUndefined();
    const definition = unwrap(composePlayerScenario([{ slot: 1, build }], {
      id: 'trace-boundary', version: '1', worldLevel: 6, points: 3, pointLimit: 5,
      enemies: [{ id: 'enemy', name: 'enemy', profile: 'enemy', team: 'enemy', slot: 1, level: 80,
        natural: false, stats: { hp: stat(10000000), atk: stat(100), def: stat(1000), spd: stat(100) } }],
      enemyProfiles: [{ id: 'enemy', skills: [] }],
    }));
    const battle = new BattleRuntime(definition);
    const completed = () => battle.history().some(record => {
      if (record.kind !== 'event') return false;
      const event = record.detail as Fact;
      return event.kind === 'skillEnded' && event.actor === build.key;
    });
    for (let step = 0; step < 12 && !completed(); step++) {
      const state = battle.advance();
      expect(state.status, disabled + ': ' + state.diagnostic).toBe('waiting');
      if (completed()) break;
      const window = state.window!;
      const chosen = window.options.find(option => option.id === 'basic') ?? window.options[0]!;
      battle.submit(window.id, chosen.id);
    }
    expect(completed(), disabled).toBe(true);
  }
});
