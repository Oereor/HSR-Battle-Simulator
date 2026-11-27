import { describe, expect, it } from 'vitest';
import { BattleEngine, SeededRandom, type BattleConfig, type BattleEvent } from '../src/index.js';

const hold = { skill: 'hold' };
const turn = { gauge: 10 };
const enemies = { kind: 'enemies' } as const;

describe('deterministic models', () => {
  it('matches an independent distance model when speed and wait distance change between turns', () => {
    const config: BattleConfig = {
      initial: ['dial-a', 'dial-b', 'rival'],
      entities: [
        { id: 'dial-a', kind: 'avatar', team: 'allies', hp: 15, stats: { speed: 3 }, action: turn, skills: ['hold'] },
        { id: 'dial-b', kind: 'avatar', team: 'allies', hp: 15, stats: { speed: 2 }, action: turn, skills: ['hold'] },
        { id: 'rival', kind: 'monster', team: 'enemies', hp: 15 },
      ],
      skills: [{ id: 'hold', kind: 'basic', ability: 'hold' }],
      abilities: [
        { id: 'hold', tasks: [] },
        { id: 'accelerate', tasks: [
          { type: 'addModifier', target: { kind: 'selected' }, modifier: 'current' },
          { type: 'advance', target: { kind: 'selected' }, fraction: { kind: 'literal', value: 0.25 } },
        ] },
      ],
      modifiers: [{ id: 'current', stats: { speed: 1 } }],
    };
    const engine = new BattleEngine(config);
    let now = 0;
    const state = [{ id: 'e1', speed: 3, remaining: 10 }, { id: 'e2', speed: 2, remaining: 10 }];
    for (let move = 0; move < 45; move++) {
      const next = state[0]!.remaining / state[0]!.speed <= state[1]!.remaining / state[1]!.speed ? 0 : 1;
      const actor = state[next]!;
      const other = state[1 - next]!;
      const elapsed = actor.remaining / actor.speed;
      now += elapsed;
      actor.remaining = 0;
      other.remaining = Math.max(0, other.remaining - other.speed * elapsed);
      expect(engine.run(), 'move ' + move).toEqual({ kind: 'input', actor: actor.id });
      expect(engine.snapshot().clock).toBeCloseTo(now, 10);
      expect(engine.snapshot().entities[1 - next]?.action?.remaining).toBeCloseTo(other.remaining, 10);

      engine.request({ kind: 'insertAbility', actor: actor.id, ability: 'accelerate', targets: [other.id] });
      expect(engine.run()).toEqual({ kind: 'input', actor: actor.id });
      other.speed++;
      other.remaining = Math.max(0, other.remaining - 2.5);
      expect(engine.snapshot().entities[1 - next]?.action?.remaining).toBeCloseTo(other.remaining, 10);
      engine.submit(hold);
      actor.remaining = 10;
    }
    const times = engine.trace().map(event => event.time);
    expect(times.every((time, i) => i === 0 || time >= times[i - 1]!)).toBe(true);
  });

  it('generates reproducible RNG streams for 64 seeds without a shared cursor', () => {
    const reference = new SeededRandom(0);
    // Known outputs for the first four Mulberry32 draws from state zero.
    expect(Array.from({ length: 4 }, () => reference.next())).toEqual([
      0.26642920868471265, 0.0003297457005828619, 0.2232720274478197, 0.1462021479383111,
    ]);
    const streams = new Set<string>();
    for (let seed = 1200; seed < 1264; seed++) {
      const left = new SeededRandom(seed);
      const right = new SeededRandom(seed);
      const values = Array.from({ length: 40 }, () => {
        const first = left.next();
        expect(right.next()).toEqual(first);
        expect(first).toBeGreaterThanOrEqual(0);
        expect(first).toBeLessThan(1);
        return first;
      });
      streams.add(JSON.stringify(values));
    }
    expect(streams.size).toBe(64);
  });

  it.each([false, true])('replays generated damage races with preparation=%s and keeps Trace observational', preparation => {
    const config: BattleConfig = {
      initial: ['button', 'target', 'target'],
      entities: [
        { id: 'button', kind: 'avatar', team: 'allies', hp: 12, action: { gauge: 1 }, stats: { speed: 1, attack: 4, critChance: 0.3 }, skills: ['tap'] },
        { id: 'target', kind: 'monster', team: 'enemies', hp: 12, stats: { defense: 1 } },
      ],
      skills: [{ id: 'tap', kind: 'basic', ability: 'tap', ...(preparation && { prepareAbility: 'calibrate' }) }],
      abilities: [
        { id: 'tap', tasks: [{ type: 'attack', target: { kind: 'random', from: enemies }, hits: [
          { power: { kind: 'literal', value: 1 } }, { power: { kind: 'literal', value: 0.5 } },
        ] }] },
        { id: 'calibrate', tasks: [{
          type: 'if', predicate: { kind: 'compare', op: 'lt', left: { kind: 'random' }, right: { kind: 'literal', value: 0.5 } },
          then: [{ type: 'setPhase', phase: 'adjusted' }], else: [{ type: 'setPhase', phase: 'steady' }],
        }] },
      ],
    };
    for (let seed = 322; seed < 362; seed++) {
      const live = new BattleEngine(config, { seed });
      const observed: BattleEvent[] = [];
      const replay = new BattleEngine(config, { seed, trace: false, observer: event => observed.push(event) });
      const input = () => ({ skill: 'tap' });
      expect(live.run(input), 'seed ' + seed).toEqual({ kind: 'finished', outcome: 'allies' });
      expect(replay.run(input)).toEqual({ kind: 'finished', outcome: 'allies' });
      expect(replay.snapshot()).toEqual(live.snapshot());
      expect(replay.trace()).toEqual([]);
      expect(observed).toEqual(live.trace());
      expect(observed.some(event => event.type === 'skillPreparationEnded' && event.abilityStage === 'preparation')).toBe(preparation);
      const seen = new Set<string>();
      for (const event of observed) {
        expect(seen.has(event.id)).toBe(false);
        if (event.causeId) expect(seen.has(event.causeId)).toBe(true);
        seen.add(event.id);
      }
    }
  });
});

it('runs the multi-unit source scenario through accumulated fractional ties', async () => {
  const { SourceDocument, compileBattlePack } = await import('../src/index.js');
  const source = SourceDocument.load(process.cwd(), 'fixtures/hardening/arena.json', 'authored-v1');
  const { config } = compileBattlePack(source.at(), { namespace: ['replay'] });
  const run = () => {
    const engine = new BattleEngine(config, { seed: 41 });
    const result = engine.run((_state, actor) => engine.legalActions(actor)[0]!.inputs[0]!);
    return { result, state: engine.snapshot(), trace: engine.trace() };
  };
  const first = run();
  expect(first.result).toEqual({ kind: 'finished', outcome: 'allies' });
  expect(first.state.entities).toHaveLength(5);
  const times = first.trace.filter(event => event.type === 'turnStarted').map(event => event.time);
  expect(times.every((time, i) => i === 0 || time >= times[i - 1]!)).toBe(true);
  expect(times).toContain(5);
  expect(times.filter(time => time === 5)).toHaveLength(2);
  expect(JSON.stringify(run())).toBe(JSON.stringify(first));
});
