import { describe, expect, it, vi } from 'vitest';
import { assemble, currentBattleIdentity, type BattleConfiguration } from '../../src/battle/assemble.js';
import { createEntityProfile } from '../../src/battle/dsl/adapter.js';
import type { DslProfile, Tasks } from '../../src/battle/dsl/ast.js';
import { identity } from '../../src/battle/dsl/context.js';
import { compileProfile } from '../../src/battle/dsl/validation.js';
import { restorePortableReplay } from '../../src/battle/portable-replay.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { solveBattle } from '../../src/battle/solver.js';
import type { StageProfile } from '../../src/battle/stage-catalog.js';
import type { BattleDefinition, EntityDefinition } from '../../src/battle/types.js';

vi.mock(import('../../src/battle/assemble.js'), async original => ({ ...await original(), assemble: vi.fn() }));

const config: BattleConfiguration = {
  stage: 1, seed: 7, party: [{ slot: 1, build: { key: 'fixture', avatarId: 1, form: 0, level: 1, promotion: 0,
    eidolon: 0, exRankIds: [], traces: [], relics: [] } }],
  opening: { techniques: [], initiation: { kind: 'entry' } },
};
const stat = { white: 100, mode: 'split', convertible: 100, converted: 0 } as const;
const ally: EntityDefinition = { id: 'ally', team: 'ally', profile: 'ally', name: 'Ally', level: 1, slot: 1,
  stats: { hp: stat, spd: stat } };
const enemy: EntityDefinition = { ...ally, id: 'a', name: 'A', profile: 'enemy', team: 'enemy', natural: false };
const self = { kind: 'self' } as const;
const enemies = { kind: 'enemies' } as const;
const loss = { kind: 'loseHp', targets: self, amount: 100 } as const;
const points = { kind: 'points', amount: 1 } as const;
const forced: Tasks = [
  { kind: 'choose', of: { kind: 'difference', left: self, right: self }, tasks: [loss], onEmpty: [points] },
  { kind: 'choose', of: self, tasks: [points] },
  { kind: 'chance', probability: 0, then: [loss], else: [points] },
  { kind: 'chance', probability: 1, then: [points], else: [loss] },
];
function fixture(includeForced = true): BattleDefinition {
  const profile: DslProfile = {
    dslVersion: 1, id: 'ally', counters: { debt: 0 },
    skills: [
      { id: 'basic', name: 'Win', category: 'basic', ability: 'finish' },
      { id: 'skill', name: 'Lose', category: 'skill', ability: 'trap' },
    ],
    triggers: [{ event: 'battleStarted', timing: 'steps', tasks: [
      ...(includeForced ? forced : []),
      { kind: 'choose', of: enemies, tasks: [{ kind: 'loseHp', targets: { kind: 'selected' }, amount: 1 }] },
      { kind: 'chance', probability: 0.5, then: [points] },
    ] }],
    abilities: {
      trap: { tasks: [
        { kind: 'counter', targets: self, key: 'debt', amount: 1 },
        { kind: 'choose', of: enemies, tasks: [loss] },
      ] },
      finish: { tasks: [
        { kind: 'if', when: { kind: 'compare', op: 'eq', left: { kind: 'counter', key: 'debt', of: self }, right: 0 },
          then: [{ kind: 'loseHp', targets: enemies, amount: 100 }], else: [loss] },
      ] },
    },
  };
  return {
    id: 'dsl-search', version: '1', points: 0, pointLimit: 5, opening: [],
    entities: [ally, enemy, { ...enemy, id: 'b', name: 'B', slot: 2 }],
    profiles: [createEntityProfile(compileProfile(profile)), { id: 'enemy', skills: [] }],
    nodeObjective: { kind: 'complete-waves', waves: 1, timeLimit: { kind: 'none' } },
  };
}

function decisions(runtime: BattleRuntime) {
  return runtime.history().filter(row => row.kind === 'decision')
    .map(row => row.detail as { selected: string; roll?: number; probability?: number });
}

describe('DSL random outcomes and solver isolation', () => {
  it('keeps seeded draws aligned after an empty set, singleton and forced chance outcomes', () => {
    const control = new BattleRuntime(fixture(false), { seed: 7 });
    const runtime = new BattleRuntime(fixture(), { seed: 7 });
    expect(control.advance().window?.kind).toBe('skill');
    expect(runtime.advance().window?.kind).toBe('skill');
    const rows = decisions(runtime);
    expect(rows.slice(0, 3)).toMatchObject([{ selected: 'ally' }, { selected: 'no', probability: 0 },
      { selected: 'yes', probability: 1 }]);
    for (const row of rows.slice(0, 3)) expect(row).not.toHaveProperty('roll');
    expect(rows.slice(3)).toEqual(decisions(control));
    expect(rows.slice(3)).toMatchObject([{ roll: expect.any(Number) }, { roll: expect.any(Number), probability: 0.5 }]);
  });

  it('asks only for genuine observed outcomes and replays those choices', () => {
    const definition = fixture();
    const runtime = new BattleRuntime(definition, { mode: 'observed' });
    const first = runtime.advance().window!;
    expect(first).toMatchObject({ kind: 'decision', origin: 'observation', options: [{ id: 'a' }, { id: 'b' }] });
    runtime.submit(first.id, 'b');
    const second = runtime.advance().window!;
    expect(second).toMatchObject({ kind: 'decision', origin: 'observation', options: [{ id: 'yes' }, { id: 'no' }] });
    runtime.submit(second.id, 'no');
    const snapshot = runtime.advance();
    expect(snapshot.points).toBe(4);
    expect(snapshot.entities.map(unit => unit.hp)).toEqual([100, 100, 99]);
    for (const row of decisions(runtime)) expect(row).not.toHaveProperty('roll');
    expect(BattleRuntime.replay(definition, runtime.exportReplay()).history()).toEqual(runtime.history());
  });

  it('loses the preferred branch, restores the frontier and independently verifies the winning replay', () => {
    const definition = fixture();
    vi.mocked(assemble).mockImplementation(configuration => ({ ok: true, diagnostics: [], value: {
      runtime: new BattleRuntime(definition, { seed: configuration.seed ?? 1 }), configuration, definition,
      identity: currentBattleIdentity(), members: [{ memberId: 'fixture', slot: 1, entityId: 'ally' }],
      stage: { occurrences: [] } as unknown as StageProfile,
    } }));
    const first = solveBattle(config, { strategy: 'frontier', budget: { branches: 1 } });
    expect(first.status, first.diagnostic).toBe('budget');
    expect(first.best).toBeUndefined();
    expect(first.prefixes).toMatchObject([{ alternative: { action: { selected: 'basic' } } }]);
    const prefix = first.prefixes[0]!.replay;
    const losing = BattleRuntime.replay(definition, prefix, { checkpoints: false });
    losing.submit(losing.advance().window!.id, 'skill');
    expect(losing.advance().status).toBe('defeat');
    expect(losing.snapshot().entities[0]!.counters[identity('ally', 'debt')]).toBe(1);

    const result = solveBattle(config, { strategy: 'frontier', targetCycle: 0 });
    expect(result.status, result.diagnostic).toBe('solved');
    expect(result.progress.branches).toBeGreaterThanOrEqual(2);
    const winner = result.best!;
    expect(winner.replay.inputs).toMatchObject([{ selected: 'basic' }]);
    const restored = restorePortableReplay(winner.replay).runtime;
    expect(restored.nodeResult()).toEqual(winner.result);
    expect(restored.snapshot().entities[0]!.counters[identity('ally', 'debt')]).toBeUndefined();
    expect(decisions(restored)).toEqual(decisions(losing).slice(0, -1));
    const fresh = new BattleRuntime(definition, { seed: 7 });
    fresh.submit(fresh.advance().window!.id, 'basic');
    expect(fresh.advance().status).toBe('victory');
    expect(fresh.history()).toEqual(restored.history());
  });
});
