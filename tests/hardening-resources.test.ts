import { describe, expect, it } from 'vitest';
import type { EntityInstance, Resource, Team } from '../src/model.js';
import { ResourceLedger } from '../src/resources.js';

const energy = { kind: 'energy' } as const;
const teamBP = { kind: 'teamBP' } as const;
const personalBP = { kind: 'entityBP' } as const;
const specialEnergy = { kind: 'special', key: 'energy' } as const;

function fixture(start = 4, max = 10) {
  const entity = (id: string, team: Team): EntityInstance => ({
    id, definitionId: `fixture:${id}`, team, kind: 'avatar', alive: true, removed: false,
    baseStats: { attack: 0, defense: 0, speed: 0 }, skills: [],
    energy: { value: start, max }, entityBP: { value: 4, max: 6 }, special: { energy: { value: 6, max: 6 } },
  });
  const entities = new Map([entity('a', 'allies'), entity('b', 'allies'), entity('e', 'enemies')].map(value => [value.id, value]));
  const teams = { allies: { value: 3, max: 5 }, enemies: { value: 2, max: 5 } };
  const ledger = new ResourceLedger({
    getEntity: id => {
      const target = entities.get(id);
      if (target === undefined) throw new Error('Unknown fixture actor ' + id);
      return target;
    },
    teamBP: teams,
  });
  return { ledger, entities, teams };
}

describe('ResourceLedger', () => {
  it('scopes addresses by resource identity and owner, coalescing duplicate team fan-out', () => {
    const { ledger } = fixture();
    expect(ledger.key('a', teamBP)).toBe(ledger.key('b', teamBP));
    expect(ledger.key('a', teamBP)).not.toBe(ledger.key('e', teamBP));
    expect(ledger.key('a', energy)).not.toBe(ledger.key('a', specialEnergy));
    expect(ledger.key('a', personalBP)).not.toBe(ledger.key('b', personalBP));
    const changes = ledger.changeBatch([
      { target: 'a', resource: teamBP, delta: -1 },
      { target: 'b', resource: teamBP, delta: -1 },
      { target: 'b', resource: energy, delta: 2 },
    ]);
    expect(changes).toEqual([
      {
        poolKey: ledger.key('a', teamBP), target: 'a', resource: teamBP, team: 'allies',
        before: 3, value: 2, previousMax: 5, max: 5, requested: -1, delta: -1,
      },
      {
        poolKey: ledger.key('b', energy), target: 'b', resource: energy,
        before: 4, value: 6, previousMax: 10, max: 10, requested: 2, delta: 2,
      },
    ]);
    expect(ledger.resource('a', energy)).toBe(4);
    expect(ledger.resource('b', teamBP)).toBe(2);
    expect(ledger.resource('e', teamBP)).toBe(2);
  });

  it('validates every batch entry before committing any pool', () => {
    const { ledger } = fixture();
    expect(() => ledger.changeBatch([
      { target: 'a', resource: energy, delta: -1 },
      { target: 'b', resource: teamBP, delta: -4 },
    ])).toThrow(/Insufficient balance/);
    expect(() => ledger.changeBatch([
      { target: 'a', resource: teamBP, delta: 1 },
      { target: 'b', resource: teamBP, delta: 2 },
    ])).toThrow(/Conflicting deltas/);
    expect(() => ledger.changeBatch([
      { target: 'a', resource: energy, delta: 1 },
      { target: 'b', resource: { kind: 'special', key: 'missing' }, delta: 0 },
    ])).toThrow(/Unknown resource/);
    expect(ledger.resource('a', energy)).toBe(4);
    expect(ledger.resource('a', teamBP)).toBe(3);
  });

  it('rejects malformed hosts which alias different resource identities to a single pool', () => {
    const { entities } = fixture();
    const actor = entities.get('a')!;
    const ledger = new ResourceLedger({
      getEntity: () => actor,
      teamBP: { allies: actor.energy!, enemies: { value: 0, max: 5 } },
    });
    expect(() => ledger.changeBatch([
      { target: 'a', resource: energy, delta: -1 },
      { target: 'a', resource: teamBP, delta: -1 },
    ])).toThrow(/alias one pool/);
    expect(ledger.resource('a', energy)).toBe(4);
  });

  it('reports clipped gains, capacity-only changes and capacity-induced value changes', () => {
    const { ledger } = fixture();
    expect(ledger.changeResource('a', teamBP, 50)).toMatchObject({ before: 3, value: 5, requested: 50, delta: 2 });
    expect(ledger.changeResource('b', teamBP, 2)).toMatchObject({ before: 5, value: 5, requested: 2, delta: 0 });
    expect(ledger.changeResource('a', teamBP, 0)).toBeUndefined();
    expect(ledger.resize('b', teamBP, 3)).toMatchObject({
      before: 5, value: 3, previousMax: 5, max: 3, requested: 0, delta: -2, team: 'allies',
    });
    expect(ledger.resize('a', teamBP, 8)).toMatchObject({
      before: 3, value: 3, previousMax: 3, max: 8, requested: 0, delta: 0,
    });
    expect(ledger.resize('b', teamBP, 8)).toBeUndefined();
    expect(() => ledger.resize('b', teamBP, -1)).toThrow(/capacity must be nonnegative/);
    expect(ledger.resource('a', teamBP)).toBe(3);
  });

  it('pays ordered mixed/alternate plans, validates stale balances and protects refund receipts', () => {
    const { ledger, entities } = fixture();
    const plan = ledger.planPayment('a', [
      [{ resource: energy, amount: 5 }],
      [{ resource: energy, amount: 1 }, { resource: teamBP, amount: 3 }, { resource: energy, amount: 2 }],
      [{ resource: specialEnergy, amount: 3 }],
    ])!;
    expect(plan.alternative).toBe(1);
    ledger.changeResource('b', teamBP, -1);
    expect(() => ledger.commitPayment(plan)).toThrow(/Insufficient balance/);
    expect(ledger.resource('a', energy)).toBe(4);
    ledger.changeResource('b', teamBP, 1);
    const { receipt, changes } = ledger.commitPayment(plan);
    expect(changes.map(change => [change.requested, change.delta, change.value])).toEqual([[-3, -3, 1], [-3, -3, 0]]);
    expect(() => ledger.commitPayment(plan)).toThrow(/already committed/);
    expect(() => ledger.refund({ ...receipt })).toThrow(/Unknown/);
    ledger.resize('b', teamBP, 2);
    expect(() => ledger.refund(receipt)).toThrow(/Insufficient capacity/);
    expect(ledger.resource('a', energy)).toBe(1);
    ledger.resize('b', teamBP, 4);
    entities.get('a')!.alive = false;
    expect(ledger.refund(receipt).map(change => [change.delta, change.value])).toEqual([[3, 4], [3, 3]]);
    expect(() => ledger.refund(receipt)).toThrow(/already refunded/);
  });

  it('handles normal decimal debits exactly and rejects a debit that rounds away from the request', () => {
    const ordinary = fixture(0.7, 1).ledger;
    const bill = ordinary.planPayment('a', [[{ resource: energy, amount: 0.1 }, { resource: energy, amount: 0.2 }]])!;
    expect(ordinary.pay(bill)).toMatchObject([{ before: 0.7, requested: -0.3, delta: -0.3, value: 0.4 }]);
    expect(ordinary.changeResource('a', energy, -0.1)).toMatchObject({ before: 0.4, delta: -0.1, value: 0.3 });
    const large = fixture(2 ** 53, 2 ** 53).ledger;
    expect(large.planPayment('a', [[{ resource: energy, amount: 1.5 }]])).toBeUndefined();
    expect(() => large.changeResource('a', energy, -1.5)).toThrow(/exactly representable/);
    expect(large.resource('a', energy)).toBe(2 ** 53);
    const tiny = fixture(Number.MIN_VALUE, Number.MIN_VALUE).ledger;
    expect(tiny.changeResource('a', energy, -Number.MIN_VALUE)).toMatchObject({ value: 0, delta: -Number.MIN_VALUE });
  });

  it('rejects an unknown configured resource kind instead of bypassing it via a free alternative', () => {
    const { ledger } = fixture();
    const unsupported = { kind: 'unknown' } as unknown as Resource;
    expect(() => ledger.planPayment('a', [[], [{ resource: unsupported, amount: 3 }]])).toThrow(/Unsupported resource kind unknown/);
  });
});

type PhysicalPool = 'personal' | 'team';
type ResourceCommand =
  | { readonly op: 'change'; readonly pool: PhysicalPool; readonly tenths: number }
  | { readonly op: 'resize'; readonly pool: PhysicalPool; readonly tenths: number }
  | { readonly op: 'batch'; readonly solo: number; readonly shared: number }
  | { readonly op: 'pay'; readonly solo: number; readonly shared: number; readonly fallback: number };

function generate(seed: number, count: number): ResourceCommand[] {
  let random = seed >>> 0;
  const draw = (limit: number) => {
    random ^= random << 13;
    random ^= random >>> 17;
    random ^= random << 5;
    return (random >>> 0) % limit;
  };
  const pool = (): PhysicalPool => draw(2) === 0 ? 'personal' : 'team';
  return Array.from({ length: count }, () => {
    switch (draw(4)) {
      case 0: return { op: 'change', pool: pool(), tenths: draw(45) - 22 };
      case 1: return { op: 'resize', pool: pool(), tenths: draw(70) };
      case 2: return { op: 'batch', solo: draw(41) - 20, shared: draw(41) - 20 };
      default: return { op: 'pay', solo: draw(24), shared: draw(24), fallback: draw(30) };
    }
  });
}

function checkModel(commands: readonly ResourceCommand[]): void {
  const { ledger, teams, entities } = fixture();
  const state = { personal: { value: 40, max: 100 }, team: { value: 30, max: 50 } };
  const key = (pool: PhysicalPool) => pool === 'personal' ? energy : teamBP;
  const check = (pool: PhysicalPool, before: number, requested: number, receipt: ReturnType<ResourceLedger['changeResource']>) => {
    if (receipt === undefined) throw new Error('Missing receipt for ' + pool);
    expect(receipt).toMatchObject({
      resource: key(pool), before: before / 10, requested: requested / 10,
      value: state[pool].value / 10, max: state[pool].max / 10, delta: (state[pool].value - before) / 10,
    });
  };
  for (const command of commands) {
    switch (command.op) {
      case 'change': {
        const { pool, tenths } = command;
        const edge = state[pool];
        const before = edge.value;
        const execute = () => ledger.changeResource('a', key(pool), tenths / 10);
        if (before + tenths < 0) {
          expect(execute).toThrow(/Insufficient balance/);
        } else if (tenths === 0) {
          expect(execute()).toBeUndefined();
        } else {
          edge.value = Math.min(edge.max, before + tenths);
          check(pool, before, tenths, execute());
        }
        break;
      }
      case 'resize': {
        const { pool, tenths } = command;
        const old = { ...state[pool] };
        const receipt = ledger.resize('a', key(pool), tenths / 10);
        if (old.max === tenths) expect(receipt).toBeUndefined();
        else {
          state[pool] = { max: tenths, value: Math.min(old.value, tenths) };
          check(pool, old.value, 0, receipt);
          expect(receipt?.previousMax).toBe(old.max / 10);
        }
        break;
      }
      case 'batch': {
        const { solo, shared } = command;
        const execute = () => ledger.changeBatch([
          { target: 'a', resource: energy, delta: solo / 10 },
          { target: 'a', resource: teamBP, delta: shared / 10 },
          { target: 'b', resource: teamBP, delta: shared / 10 },
        ]);
        if (state.personal.value + solo < 0 || state.team.value + shared < 0) {
          expect(execute).toThrow(/Insufficient balance/);
        } else {
          const changes = execute();
          let cursor = 0;
          for (const [pool, change] of [['personal', solo], ['team', shared]] as const) {
            if (change === 0) continue;
            const before = state[pool].value;
            state[pool].value = Math.min(state[pool].max, before + change);
            check(pool, before, change, changes[cursor++]);
          }
          expect(changes).toHaveLength(cursor);
        }
        break;
      }
      case 'pay': {
        const { solo, shared, fallback } = command;
        const mixed = state.personal.value >= solo && state.team.value >= shared;
        const payable = mixed || state.team.value >= fallback;
        const payment = ledger.planPayment('a', [
          [{ resource: energy, amount: solo / 10 }, { resource: teamBP, amount: shared / 10 }],
          [{ resource: teamBP, amount: fallback / 10 }],
        ]);
        if (!payable) expect(payment).toBeUndefined();
        else {
          expect(payment?.alternative).toBe(mixed ? 0 : 1);
          const changes = ledger.pay(payment!);
          let cursor = 0;
          for (const [pool, amount] of [['personal', mixed ? solo : 0], ['team', mixed ? shared : fallback]] as const) {
            if (amount === 0) continue;
            const before = state[pool].value;
            state[pool].value -= amount;
            check(pool, before, -amount, changes[cursor++]);
          }
          expect(changes).toHaveLength(cursor);
        }
        break;
      }
    }
    expect(entities.get('a')?.energy).toEqual({ value: state.personal.value / 10, max: state.personal.max / 10 });
    expect(teams.allies).toEqual({ value: state.team.value / 10, max: state.team.max / 10 });
  }
}

function minimizesFailure(commands: readonly ResourceCommand[]): readonly ResourceCommand[] {
  let reduced = commands;
  for (let width = Math.floor(commands.length / 2); width >= 1; width = Math.floor(width / 2)) {
    for (let offset = 0; offset + width <= reduced.length;) {
      const next = [...reduced.slice(0, offset), ...reduced.slice(offset + width)];
      try {
        checkModel(next);
        offset++;
      } catch {
        reduced = next;
      }
    }
  }
  return reduced;
}

it('matches an independent integer-tenths model through generated transactions', () => {
  const startSeed = 0x58b45123;
  for (let index = 0; index < 48; index++) {
    const seed = startSeed + index;
    const commands = generate(seed, 60);
    try {
      checkModel(commands);
    } catch (cause) {
      throw new Error(`Resource model seed ${seed}, reduced commands ${JSON.stringify(minimizesFailure(commands))}`, { cause });
    }
  }
});
