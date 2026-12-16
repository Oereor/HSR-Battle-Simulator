import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import fc from 'fast-check';
import { it } from 'vitest';
import { BattleRuntime, battleScenarios, createScenarioDefinition } from '../../src/index.js';
import { BattleState } from '../../src/battle/state.js';
import { checkSnapshot, checkTrace } from './invariants.js';

const explore = process.env.HSR_EXPLORE === '1';
const seed = Number(process.env.HSR_SEED ?? 150703);
const config = { seed, ...(process.env.HSR_PATH ? { path: process.env.HSR_PATH } : {}) };

it('独立模型验证战技点支付、上限和透支回滚', () => {
  const definition = createScenarioDefinition('archer-moc');
  fc.assert(fc.property(fc.array(fc.integer({ min: -8, max: 8 }), { minLength: 12, maxLength: 40 }), changes => {
    const state = new BattleState(definition);
    let balance = definition.points;
    for (const amount of changes) {
      const before = state.view().revision;
      const pay = () => state.effects('test', [{ kind: 'points', amount }]);
      if (balance + amount < 0) {
        assert.throws(pay, /Insufficient/);
        assert.equal(state.view().revision, before);
      } else {
        pay();
        balance = Math.min(definition.pointLimit, balance + amount);
      }
      assert.equal(state.view().points, balance);
    }
  }), { seed, numRuns: explore ? 100 : 15 });
}, 60000);

for (const { id } of battleScenarios) {
  it(id + ' 随机合法游走、非法注入和确定性', () => {
    const definition = createScenarioDefinition(id);
    let failure;
    const result = fc.check(fc.property(fc.nat(0xffffffff), fc.boolean(),
      fc.array(fc.nat(255), { minLength: 1, maxLength: explore ? 100 : 32 }), (battleSeed, observed, commands) => {
        const b = new BattleRuntime(definition, { seed: battleSeed, mode: observed ? 'observed' : 'seeded' });
        try {
          let previous = 'never';
          for (const n of commands) {
            const s = b.advance();
            checkSnapshot(s);
            const w = s.window;
            if (!w) break;
            const replay = b.exportReplay();
            const options = b.ultimateOptions();
            const u = options[n % options.length];
            assert.throws(() => b.submit(w.id, 'invalid/' + n));
            if (previous !== w.id) assert.throws(() => b.submit(previous, w.options[0]!.id));
            assert.throws(() => b.queueUltimate(u?.actor ?? 'missing', 'invalid', w.id));
            assert.deepEqual(b.snapshot(), s);
            assert.deepEqual(b.exportReplay(), replay);
            previous = w.id;
            if (u && n % 3 !== 0) {
              b.queueUltimate(u.actor, u.skill, w.id);
              const reserved = b.exportReplay();
              assert.throws(() => b.queueUltimate(u.actor, u.skill, b.snapshot().window?.id));
              assert.deepEqual(b.exportReplay(), reserved);
            } else b.submit(w.id, w.options[n % w.options.length]!.id);
          }
          checkSnapshot(b.advance());
          checkTrace(b.history());
          const restored = BattleRuntime.replay(definition, b.exportReplay());
          assert.deepEqual(restored.snapshot(), b.snapshot());
          assert.deepEqual(restored.history(), b.history());
        } catch (error) {
          failure = { replay: b.exportReplay(), window: b.snapshot().window, error: String(error) };
          throw error;
        }
      }), { ...config, numRuns: explore ? 20 : 5,
        examples: [[1, false, Array.from({ length: explore ? 90 : 24 }, (_, i) => i + 1)]] });
    if (result.failed) {
      mkdirSync('test-results', { recursive: true });
      const file = 'test-results/' + id + '-failure.json';
      writeFileSync(file, JSON.stringify({ id, seed, path: result.counterexamplePath, minimal: result.counterexample,
        explore, initial: new BattleRuntime(definition).snapshot(), failure }, null, 2));
      throw new Error(file + ' ' + String(result.errorInstance), { cause: result.errorInstance });
    }
  }, explore ? 240000 : 60000);
}

it('独立费用模型区分预约、失效与实际扣能', () => {
  const original = createScenarioDefinition('archer-moc');
  fc.assert(fc.property(fc.integer({ min: 1, max: 100 }), fc.integer({ min: 0, max: 100 }),
    fc.boolean(), (cost, energy, drain) => {
      const b = new BattleRuntime({ id: 'reservation', version: '1', points: 0, pointLimit: 5,
        entities: [original.entities.find(e => e.id === 'archer')!, original.entities.find(e => e.team === 'enemy')!]
          .map(e => ({ ...e, profile: e.id, natural: e.id === 'archer', initialEnergy: energy, energyMax: 100 })),
        profiles: [{ id: 'archer', skills: [
          { id: 'basic', category: 'basic', name: 'basic', plan: () => [] },
          { id: 'ult', category: 'ultimate', name: 'ult', energyCost: cost, plan: () => [] },
        ] }, { id: original.entities.find(e => e.team === 'enemy')!.id, skills: [] }],
        opening: drain ? [{ kind: 'energy', entity: 'archer', amount: -100 }] : [] });
      const read = () => b.snapshot().entities[0]!.energy;
      assert.equal(b.ultimateOptions().length, Number(energy >= cost));
      if (energy < cost) {
        assert.throws(() => b.queueUltimate('archer', 'ult'));
        assert.equal(read(), energy);
        return;
      }
      b.queueUltimate('archer', 'ult');
      assert.equal(read(), energy);
      assert.throws(() => b.queueUltimate('archer', 'ult'));
      checkSnapshot(b.advance());
      assert.equal(read(), drain ? 0 : energy - cost);
      const events = b.history();
      assert.equal(events.filter(e => e.kind === 'requestStarted').length, Number(!drain));
      assert.equal(events.filter(e => e.kind === 'requestCancelled').length, Number(drain));
      checkTrace(events);
    }), { seed, numRuns: explore ? 100 : 25 });
}, 60000);
