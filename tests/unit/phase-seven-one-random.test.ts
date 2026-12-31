import { describe, expect, it, vi } from 'vitest';
import { assemble, currentBattleIdentity, type BattleConfiguration } from '../../src/battle/assemble.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { advanceSolver, applySolverAction } from '../../src/battle/solver-driver.js';
import { solveBattle } from '../../src/battle/solver.js';
import type { StageProfile } from '../../src/battle/stage-catalog.js';
import type { BattleDefinition, EntityDefinition, Skill, Step } from '../../src/battle/types.js';

vi.mock(import('../../src/battle/assemble.js'), async original => ({ ...await original(), assemble: vi.fn() }));

const options = (...ids: string[]) => ids.map(id => ({ id, label: id }));
const draw = (label: string, ...ids: string[]): Step => ({
  kind: 'choose', input: 'random', label, options: () => options(...ids), select: () => [],
});
const probe = draw('probe', 'x', 'y');
const stat = { white: 100, mode: 'split', convertible: 100, converted: 0 } as const;
const ally: EntityDefinition = { id: 'ally', team: 'ally', profile: 'ally', name: 'Ally', level: 1, slot: 1,
  stats: { hp: stat, spd: stat, atk: stat, def: stat } };
const enemy: EntityDefinition = { ...ally, id: 'old', name: 'Old', profile: 'enemy', team: 'enemy', natural: false };
const skills: Skill[] = ['basic', 'skill'].map(category => ({
  id: category, name: category, category: category === 'skill' ? 'skill' : 'basic',
  plan: view => {
    const target = view.entities.find(unit => unit.definition.team === 'enemy' && unit.hp > 0)!.definition.id;
    const extra: Step[] = category === 'skill' ? [
      draw('extra', 'a', 'b'), { kind: 'counter', entity: 'ally', key: 'local', amount: 1 },
      { kind: 'modifier', modifier: { id: 'temp', key: 'temp', holder: 'ally', source: 'ally', name: 'Temp',
        lifetime: { entity: 'ally', turns: 3 } } },
      { kind: 'enqueue', request: { actor: 'ally', kind: 'followUp', label: 'carry', acrossWave: 'retain',
        steps: [{ kind: 'choose', input: 'random', label: 'retarget',
          options: current => current.entities.filter(e => e.definition.team === 'enemy' && e.hp > 0)
            .map(e => ({ id: e.definition.id, label: e.definition.id })),
          select: selected => [{ kind: 'loseHp', target: selected, source: 'ally', amount: 1 }],
        }] } },
    ] : [];
    return [...extra, probe, { kind: 'loseHp', target, source: 'ally', amount: 100 }];
  },
}));

function fixture(opening: Step[]): BattleDefinition {
  return { id: 'phase-seven-one-c', version: '1', entities: [ally, enemy], points: 3, pointLimit: 5,
    profiles: [{ id: 'ally', skills }, { id: 'enemy', skills: [] }], opening,
    nextWaves: [{ entities: [{ ...enemy, id: 'new', name: 'New' }] }],
    nodeObjective: { kind: 'complete-waves', waves: 2, timeLimit: { kind: 'none' } } };
}

function decisions(runtime: BattleRuntime) {
  return runtime.history().filter(entry => entry.kind === 'decision')
    .map(entry => ({ label: entry.label, ...entry.detail as { roll?: number; selected: string } }));
}

function next(runtime: BattleRuntime) {
  const stop = advanceSolver(runtime);
  if (stop.kind !== 'decision') throw new Error(JSON.stringify(stop));
  return stop;
}

function choose(runtime: BattleRuntime, id: string) {
  const action = next(runtime).actions.find(a => a.kind === 'choose' && a.selected === id)!;
  applySolverAction(runtime, action);
}

describe('Phase 7.1 C — simulator characterization', () => {
  it('distinguishes empty fallback, forced outcomes and genuine draws using the next roll', () => {
    function run(...before: Step[]) {
      const runtime = new BattleRuntime(fixture([...before, probe]), { seed: 1 });
      const snapshot = runtime.advance();
      expect(snapshot.status, snapshot.diagnostic).toBe('waiting');
      return decisions(runtime);
    }
    const baseline = run();
    expect(baseline).toMatchObject([{ label: 'probe', roll: 1015568748 / 2 ** 32 }]);
    expect(run({ kind: 'choose', label: 'empty', input: 'random', options: () => [], select: () => [],
      onEmpty: () => [] })).toEqual(baseline);
    const blocked = new BattleRuntime(fixture([draw('empty'), probe]));
    expect(blocked.advance()).toMatchObject({ status: 'blocked', diagnostic: expect.stringContaining('没有合法随机结果') });
    expect(decisions(blocked)).toEqual([]);
    for (const step of [draw('one', 'only'), ...[0, 1].map((p): Step => ({
      kind: 'chance', label: 'forced', probability: () => p, success: () => [],
    }))]) {
      const rows = run(step);
      expect(rows[0]).not.toHaveProperty('roll');
      expect(rows.slice(1)).toEqual(baseline);
    }
    expect(run(draw('two', 'a', 'b'))).toMatchObject([
      { roll: baseline[0]!.roll }, { label: 'probe', roll: 1586005467 / 2 ** 32 },
    ]);
  });

  it('rechecks life at the bounce, preserving eligible order and skipping empty hits', () => {
    function run(damage: number, ids: string[], allowDepletedTarget = false) {
      const definition = fixture([{ kind: 'attack', attack: {
        actor: 'ally', category: 'skill', label: 'test', element: 'physical', trueDamage: true,
        deferDefeat: true, allowDepletedTarget, hits: [
          { targets: ['old'], flat: damage, crit: false },
          { targets: [], flat: 1, crit: false, randomTarget: { label: 'bounce', options: () => options(...ids) } },
        ],
      } }, probe]);
      const runtime = new BattleRuntime({ ...definition, entities: [ally, enemy, { ...enemy, id: 'other', slot: 2 }] });
      const snapshot = runtime.advance();
      expect(snapshot.status, snapshot.diagnostic).toBe('waiting');
      return decisions(runtime).filter(row => row.label === 'bounce' || row.label === 'probe');
    }
    expect(run(1, ['other', 'old'])[0]).toMatchObject({ selected: 'other', options: options('other', 'old') });
    expect(run(1, ['old', 'other'])[0]).toMatchObject({ selected: 'old' });
    expect(run(100, ['old', 'other'])).toMatchObject([
      { selected: 'other', options: options('other') }, { label: 'probe', roll: 1015568748 / 2 ** 32 },
    ]);
    expect(run(100, ['old'])).toMatchObject([{ label: 'probe', roll: 1015568748 / 2 ** 32 }]);
    expect(run(100, ['old', 'other'], true)[0]).toMatchObject({ options: options('old', 'other') });
  });

  it('isolates divergent siblings across same-slot wave replacement in either traversal order', () => {
    const definition = fixture([draw('opening', 'a', 'b')]);
    const root = new BattleRuntime(definition);
    const before = next(root);
    const prefix = root.exportReplay();
    const restore = () => BattleRuntime.replay(definition, prefix, { checkpoints: false });
    function run(runtime: BattleRuntime, id: string) {
      expect(next(runtime)).toEqual(before);
      choose(runtime, id);
      const decision = next(runtime);
      expect(decision.progress.wave).toBe(2);
      const snapshot = runtime.snapshot();
      expect(snapshot.entities.filter(e => e.definition.team === 'enemy' && e.hp > 0)
        .map(e => e.definition.id)).toEqual(['new']);
      expect(snapshot.entities.find(e => e.definition.id === 'ally')!.counters.local)
        .toBe(id === 'skill' ? 1 : undefined);
      expect(snapshot.modifiers.some(m => m.id === 'temp')).toBe(id === 'skill');
      const carry = runtime.history().filter(e => e.kind === 'requestStarted' && e.label === 'carry');
      expect(carry).toHaveLength(id === 'skill' ? 1 : 0);
      expect(decisions(runtime).filter(e => e.label === 'retarget').map(e => e.selected))
        .toEqual(id === 'skill' ? ['new'] : []);
      expect(snapshot.entities.find(e => e.definition.id === 'new')!.hp).toBe(id === 'skill' ? 99 : 100);
      choose(runtime, 'basic');
      expect(advanceSolver(runtime)).toMatchObject({ kind: 'terminal', result: { status: 'won' } });
      const replay = runtime.exportReplay();
      expect(BattleRuntime.replay(definition, replay).history()).toEqual(runtime.history());
      return { decision, snapshot, replay, trace: runtime.history(), rolls: decisions(runtime) };
    }
    const left = restore();
    const right = restore();
    const a = run(left, 'skill');
    expect(right.exportReplay()).toEqual(prefix);
    const b = run(right, 'basic');
    expect(a.rolls.at(-1)?.roll).not.toBe(b.rolls.at(-1)?.roll);
    const secondLeft = restore();
    expect(run(restore(), 'basic')).toEqual(b);
    expect(run(secondLeft, 'skill')).toEqual(a);
    expect(root.exportReplay()).toEqual(prefix);
  });

  it('rebuilds short, medium and long legal prefixes without relying on timing thresholds', () => {
    const wait: Skill = { id: 'wait', name: 'wait', category: 'basic', plan: () => [probe] };
    const base = fixture([]);
    const definition = { ...base, profiles: [{ id: 'ally', skills: [wait, ...skills] }, base.profiles[1]!] };
    const runtime = new BattleRuntime(definition, { checkpoints: false });
    for (let i = 1; i <= 16; i++) {
      choose(runtime, 'wait');
      if (![1, 4, 16].includes(i)) continue;
      const expected = next(runtime);
      const prefix = runtime.exportReplay();
      const restore = () => BattleRuntime.replay(definition, prefix, { checkpoints: false });
      expect(next(restore())).toEqual(expected);
      if (process.env.MEASURE_PREFIX) {
        const samples = Array.from({ length: 11 }, () => {
          const start = performance.now();
          restore();
          return performance.now() - start;
        }).sort((a, b) => a - b);
        console.info({ moves: i, tick: prefix.end, bytes: Buffer.byteLength(JSON.stringify(prefix)), medianMs: samples[5] });
      }
    }
  });

  it('keeps search scoring independent from the battle draw at the same prefix', () => {
    const definition = fixture([draw('opening', 'a', 'b')]);
    const config: BattleConfiguration = {
      stage: 1, seed: 7, party: [{ slot: 1, build: { key: 'fixture', avatarId: 1, form: 0, level: 1, promotion: 0,
        eidolon: 0, exRankIds: [], traces: [], relics: [] } }],
      opening: { techniques: [], initiation: { kind: 'entry' } },
    };
    vi.mocked(assemble).mockImplementation(configuration => ({ ok: true, diagnostics: [], value: {
      runtime: new BattleRuntime(definition, { seed: configuration.seed ?? 1 }), configuration, definition,
      identity: currentBattleIdentity(), members: [{ memberId: 'fixture', slot: 1, entityId: 'ally' }],
      stage: { occurrences: [] } as unknown as StageProfile,
    } }));
    const prefixes = [1, 42].map(searchSeed => solveBattle(config, {
      searchSeed, strategy: 'frontier', budget: { branches: 1 },
    }).prefixes[0]!);
    expect(prefixes[0]!.score).not.toEqual(prefixes[1]!.score);
    const independent = new BattleRuntime(definition, { seed: 7, checkpoints: false });
    next(independent);
    for (const { replay } of prefixes) {
      expect(replay).toEqual(independent.exportReplay());
      expect(decisions(BattleRuntime.replay(definition, replay))).toEqual(decisions(independent));
    }
  });
});
