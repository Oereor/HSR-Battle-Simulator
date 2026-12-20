import { describe, expect, it, vi } from 'vitest';
import { assemble, currentBattleIdentity, type BattleConfiguration } from '../../src/battle/assemble.js';
import { restorePortableReplay } from '../../src/battle/portable-replay.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { checkSolverStability, solveBattle } from '../../src/battle/solver.js';
import type { StageProfile } from '../../src/battle/stage-catalog.js';
import type { BattleDefinition, EntityDefinition, Skill } from '../../src/battle/types.js';

vi.mock(import('../../src/battle/assemble.js'), async original => ({ ...await original(), assemble: vi.fn() }));

const config: BattleConfiguration = {
  stage: 1, seed: 7, party: [{ slot: 1, build: { key: 'fixture', avatarId: 1, form: 0, level: 1, promotion: 0,
    eidolon: 0, exRankIds: [], traces: [], relics: [] } }],
  opening: { techniques: [], initiation: { kind: 'entry' } },
};

function install(waveCount = 1, alternateUltimate = false) {
  const stat = (white: number) => ({ white, mode: 'split' as const, convertible: white, converted: 0 });
  const ally: EntityDefinition = { id: 'ally', team: 'ally', profile: 'ally', name: 'Ally', level: 1, slot: 1,
    stats: { hp: stat(100), spd: stat(100) } };
  const enemy: EntityDefinition = { ...ally, id: 'enemy', name: 'Enemy', profile: 'enemy', team: 'enemy', natural: false };
  const legal: Skill = { id: 'basic', name: 'Win', category: 'basic', plan: view => [{
    kind: 'loseHp', source: ally.id, target: view.entities.find(unit => unit.definition.team === 'enemy' && unit.hp > 0)!.definition.id,
    amount: 100,
  }] };
  const decoy: Skill = { id: 'skill', name: 'Lose', category: 'skill',
    plan: () => [{ kind: 'loseHp', target: ally.id, source: ally.id, amount: 100 }] };
  const ultimate: Skill = { id: 'ultimate', name: 'Wait', category: 'ultimate', energyCost: 100, plan: () => [] };
  const definition: BattleDefinition = {
    id: 'solver-alternative-fixture', version: '1', entities: [ally, enemy], points: 3, pointLimit: 5,
    profiles: [{ id: 'ally', skills: [legal, decoy] }, { id: 'enemy', skills: [] }], opening: [],
    nextWaves: waveCount > 1 ? [{ entities: [{ ...enemy, id: 'enemy-2' }] }] : [],
    nodeObjective: { kind: 'complete-waves', waves: waveCount, timeLimit: { kind: 'none' } },
  };
  vi.mocked(assemble).mockImplementation(configuration => {
    const seeded = alternateUltimate && configuration.seed !== config.seed ? { ...definition,
      entities: [{ ...ally, energyMax: 100, initialEnergy: 100 }, enemy],
      profiles: [{ id: 'ally', skills: [legal, decoy, ultimate] }, { id: 'enemy', skills: [] }],
    } : definition;
    return { ok: true, diagnostics: [], value: {
      runtime: new BattleRuntime(seeded, { seed: configuration.seed ?? 1 }), configuration, definition: seeded,
      identity: currentBattleIdentity(), members: [{ memberId: 'fixture', slot: 1, entityId: 'ally' }],
      stage: { occurrences: [] } as unknown as StageProfile,
    } };
  });
}

describe('automatic battle search', () => {
  it('tries a genuinely different legal action after its preferred rollout loses', () => {
    install();
    const result = solveBattle(config, { targetCycle: 0, strategy: 'frontier' });
    expect(result.status).toBe('solved');
    expect(result.progress.branches).toBeGreaterThanOrEqual(2);
    expect(result.best?.replay).toMatchObject({ schema: 4, goal: { status: 'won', cycle: 0 } });
    expect(result.best?.replay.inputs).toEqual([expect.objectContaining({ selected: 'basic' })]);
    expect(restorePortableReplay(result.best!.replay).runtime.nodeResult()).toEqual(result.best?.result);
    expect(checkSolverStability(result.best!, [2])[0]).toMatchObject({ seed: 2, result: { status: 'won' } });
  });

  it('resumes an eligible prefix, keeping the node and search budgets separate', () => {
    install(2);
    const first = solveBattle(config, { strategy: 'frontier', targetCycle: 0, budget: { branches: 1 } });
    expect(first).toMatchObject({ status: 'budget', progress: { stopReason: 'branches' }, prefixes: [expect.anything()] });
    const result = solveBattle(config, { targetCycle: 0, strategy: 'hybrid', budget: { rolloutCount: 0 }, seedPrefixes: first.prefixes });
    expect(result.best?.result).toMatchObject({ status: 'won', cycle: 0, actionValue: 200, wavesCleared: 2 });
    expect(result.best?.waveActionValues).toEqual([100, 100]);
  });

  it('reflects cancellation without reporting a battle loss', () => {
    install();
    const result = solveBattle(config, {}, { cancelled: () => true });
    expect(result).toMatchObject({ status: 'cancelled', progress: { branches: 0 } });
    expect(result.best).toBeUndefined();
  });

  it('replays the same player actions through additional optional ultimate opportunities', () => {
    install(1, true);
    const result = solveBattle(config, { strategy: 'frontier', sample: 'every-step' });
    expect(result.status).toBe('solved');
    const check = checkSolverStability(result.best!, [2]);
    expect(check[0]).toEqual({ seed: 2, result: result.best!.result });
  });
});
