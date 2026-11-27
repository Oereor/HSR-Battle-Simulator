import { describe, expect, it } from 'vitest';
import { ModifierRuntime, type ModifierTick } from '../src/modifiers.js';
import type { ModifierDefinition } from '../src/model.js';

function runtime(...definitions: readonly ModifierDefinition[]): ModifierRuntime {
  let id = 0;
  return new ModifierRuntime(new Map(definitions.map(definition => [definition.id, definition])), () => `m${++id}`);
}

describe('ModifierRuntime', () => {
  it('keeps transfer provenance, categories and per-instance variables through stacking and refresh', () => {
    const modifiers = runtime({
      id: 'charge', stacking: 'stack', duration: 2, maxStacks: 2,
      categories: ['buff'], flags: ['noAction'], variables: { marks: 0 },
    });
    const first = modifiers.add('charge', 'owner', 'source', { executionId: 'x1', abilityId: 'source:legacy' });
    expect(first.kind).toBe('created');
    first.instance.variables.set('marks', 3);
    modifiers.tick({ event: 'turnEnded', actor: 'owner', turn: 'natural' });
    expect(modifiers.add('charge', 'owner', 'source', { executionId: 'x2' })).toMatchObject({
      kind: 'stacked', previousStacks: 1, previousRemaining: 1,
      instance: {
        id: first.instance.id, sourceExecutionId: 'x1', sourceAbilityId: 'source:legacy', categories: ['buff'],
        remaining: 2, stacks: 2,
      },
    });
    expect(modifiers.add('charge', 'owner', 'source').kind).toBe('refreshed');
    const anotherSource = modifiers.add('charge', 'owner', 'other');
    expect(anotherSource.kind).toBe('created');
    expect(first.instance.variables.get('marks')).toBe(3);
    expect(anotherSource.instance.variables.get('marks')).toBe(0);
    modifiers.remove(first.instance.id);
    expect(modifiers.owned('owner').map(instance => instance.flags)).toEqual([['noAction']]);
  });

  it('scopes child merging to the parent instance and detaches any instance at most once', () => {
    const modifiers = runtime({ id: 'parent' }, { id: 'child', stacking: 'refresh' });
    const first = modifiers.add('parent', 'owner', 'source').instance;
    const second = modifiers.add('parent', 'owner', 'source').instance;
    const childA = modifiers.add('child', 'other', 'source', { parentId: first.id }).instance;
    const childB = modifiers.add('child', 'other', 'source', { parentId: second.id }).instance;
    expect(modifiers.add('child', 'other', 'source', { parentId: first.id }).instance).toBe(childA);
    expect(modifiers.children(first.id)).toEqual([childA]);
    expect(modifiers.children(second.id)).toEqual([childB]);
    expect(modifiers.remove(first.id)).toBe(first);
    expect(modifiers.active(first.id)).toBe(false);
    expect(modifiers.remove(first.id)).toBeUndefined();
    expect(modifiers.children(first.id)).toEqual([childA]);
    expect(() => modifiers.add('child', 'other', 'source', { parentId: first.id })).toThrow(/parent is not installed/);
    expect(modifiers.remove(childA.id)).toBe(childA);
    expect(modifiers.remove(childA.id)).toBeUndefined();
    expect(modifiers.get(childB.id)).toBe(childB);
  });

  it('distinguishes same-source ignore from owner-wide uniqueness', () => {
    const modifiers = runtime({ id: 'personal', stacking: 'ignore', duration: 2 }, { id: 'unique', stacking: 'uniqueOwner' });
    const first = modifiers.add('personal', 'owner', 'source').instance;
    modifiers.tick({ event: 'turnEnded', actor: 'owner', turn: 'natural' });
    expect(modifiers.add('personal', 'owner', 'source')).toEqual({ kind: 'ignored', instance: first });
    expect(first.remaining).toBe(1);
    expect(modifiers.add('personal', 'owner', 'other').kind).toBe('created');
    const unique = modifiers.add('unique', 'owner', 'source').instance;
    expect(modifiers.add('unique', 'owner', 'other')).toEqual({ kind: 'ignored', instance: unique });
    expect(unique.source).toBe('source');
    expect(modifiers.add('unique', 'other', 'source').kind).toBe('created');
  });

  it('counts independent owner/source boundaries and reports each depletion once', () => {
    const modifiers = runtime(
      { id: 'owner-end', duration: 1, timing: { event: 'turnEnded', subject: 'owner', turn: 'natural', skill: 'nonUltimate' } },
      { id: 'source-start', duration: 1, timing: { event: 'turnStarted', subject: 'source', turn: 'insertAction' } },
      { id: 'indefinite' },
    );
    const owner = modifiers.add('owner-end', 'ember', 'coal').instance;
    const source = modifiers.add('source-start', 'ember', 'coal').instance;
    const permanent = modifiers.add('indefinite', 'ember', 'coal').instance;
    expect(modifiers.tick({ event: 'turnEnded', actor: 'ember', turn: 'natural', skill: 'ultimate' })).toEqual([]);
    expect(modifiers.tick({ event: 'turnEnded', actor: 'ember', turn: 'insertAction', skill: 'basic' })).toEqual([]);
    expect(modifiers.tick({ event: 'turnStarted', actor: 'ember', turn: 'insertAction' })).toEqual([]);
    expect(modifiers.tick({ event: 'turnStarted', actor: 'coal', turn: 'insertAction' })).toEqual([source]);
    expect(modifiers.tick({ event: 'turnEnded', actor: 'ember', turn: 'natural', skill: 'basic' })).toEqual([owner]);
    expect(modifiers.tick({ event: 'turnEnded', actor: 'ember', turn: 'natural', skill: 'basic' })).toEqual([]);
    expect([owner.remaining, source.remaining, permanent.remaining]).toEqual([0, 0, undefined]);
  });

  it('rejects unknown policies, invalid durations and recycled instance IDs', () => {
    expect(() => runtime({ id: 'unsafe', stacking: 'unknown' } as unknown as ModifierDefinition)).toThrow(/unsupported stacking/);
    expect(() => runtime({ id: 'unsafe', duration: -1 })).toThrow(/positive safe integer/);
    expect(() => runtime({ id: 'unsafe', timing: { event: 'turnEnded', subject: 'source', turn: 'unknown' } } as unknown as ModifierDefinition)).toThrow(/unsupported timing/);
    const modifiers = new ModifierRuntime(new Map([['valid', { id: 'valid' }]]), () => 'fixed-id');
    modifiers.remove(modifiers.add('valid', 'owner', 'source').instance.id);
    expect(() => modifiers.add('valid', 'owner', 'source')).toThrow(/reused Modifier instance ID/);
  });
});

const entities = ['ember', 'coal', 'ash'] as const;
const definitions = [
  { id: 'stacked', stacking: 'stack', maxStacks: 3, duration: 3 },
  { id: 'source-start', duration: 2, timing: { event: 'turnStarted', subject: 'source', turn: 'insertAction' } },
  { id: 'owner-natural', stacking: 'refresh', duration: 1, timing: { event: 'turnEnded', subject: 'owner', turn: 'natural', skill: 'nonUltimate' } },
  { id: 'unique', stacking: 'uniqueOwner' },
] as const satisfies readonly ModifierDefinition[];
type DefinitionId = typeof definitions[number]['id'];
type Command =
  | { readonly op: 'add'; readonly definition: DefinitionId; readonly owner: string; readonly source: string }
  | { readonly op: 'remove'; readonly index: number }
  | ({ readonly op: 'tick' } & ModifierTick);

function generate(seed: number, count: number): Command[] {
  let entropy = seed >>> 0;
  const sample = (limit: number) => {
    entropy = (Math.imul(entropy, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((entropy / 0x1_0000_0000) * limit);
  };
  return Array.from({ length: count }, () => {
    const operation = sample(8);
    if (operation <= 3) {
      return { op: 'add', definition: definitions[operation]!.id, owner: entities[sample(3)]!, source: entities[sample(3)]! };
    }
    if (operation === 4) return { op: 'remove', index: sample(9) };
    return {
      op: 'tick',
      actor: entities[sample(3)]!,
      event: sample(2) ? 'turnEnded' : 'turnStarted',
      turn: sample(2) ? 'natural' : 'insertAction',
      skill: sample(2) ? 'ultimate' : 'basic',
    };
  });
}

function checkModel(commands: readonly Command[]): void {
  const modifiers = runtime(...definitions);
  const counters = new Map<string, number>();
  const rows: {
    id: string; definition: DefinitionId; owner: string; source: string; stacks: number;
    clock: string; expiresAt?: number;
  }[] = [];
  const clockValue = (key: string) => counters.get(key) ?? 0;
  let ids = 0;
  for (const command of commands) {
    if (command.op === 'add') {
      const { definition, owner, source } = command;
      const actual = modifiers.add(definition, owner, source);
      const old = rows.find(row => row.definition === definition && row.owner === owner && row.source === source);
      if (definition === 'unique' && rows.some(row => row.definition === 'unique' && row.owner === owner)) {
        expect(actual.kind).toBe('ignored');
      } else if (definition === 'stacked' && old) {
        const pre = old.stacks;
        old.stacks = Math.min(3, pre + 1);
        old.expiresAt = clockValue(old.clock) + 3;
        expect(actual.kind).toBe(pre === 3 ? 'refreshed' : 'stacked');
      } else if (definition === 'owner-natural' && old) {
        old.expiresAt = clockValue(old.clock) + 1;
        expect(actual.kind).toBe('refreshed');
      } else {
        const clock = definition === 'stacked' ? `end/${owner}`
          : definition === 'owner-natural' ? `natural/${owner}` : `insert/${source}`;
        const length = definition === 'stacked' ? 3 : definition === 'owner-natural' ? 1 : 2;
        rows.push({ id: `m${++ids}`, definition, owner, source, stacks: 1, clock,
          ...(definition === 'unique' ? {} : { expiresAt: clockValue(clock) + length }) });
        expect(actual.kind).toBe('created');
      }
    } else if (command.op === 'remove') {
      const row = rows[command.index];
      const id = row?.id ?? 'm-unused';
      expect(modifiers.remove(id)?.id).toBe(row?.id);
      expect(modifiers.remove(id)).toBeUndefined();
      if (row) rows.splice(command.index, 1);
    } else {
      const changes: string[] = [];
      if (command.event === 'turnEnded') {
        changes.push(`end/${command.actor}`);
        if (command.turn === 'natural' && command.skill !== 'ultimate') changes.push(`natural/${command.actor}`);
      } else if (command.turn === 'insertAction') {
        changes.push(`insert/${command.actor}`);
      }
      for (const key of changes) counters.set(key, clockValue(key) + 1);
      const dead = rows.filter(row => changes.includes(row.clock) && row.expiresAt === clockValue(row.clock));
      expect(modifiers.tick(command).map(instance => instance.id)).toEqual(dead.map(row => row.id));
      for (const row of dead) {
        rows.splice(rows.indexOf(row), 1);
        expect(modifiers.remove(row.id)?.id).toBe(row.id);
      }
    }
    expect(modifiers.values().map(instance => [
      instance.id, instance.definitionId, instance.owner, instance.source, instance.stacks, instance.remaining,
    ])).toEqual(rows.map(row => [
      row.id, row.definition, row.owner, row.source, row.stacks,
      row.expiresAt === undefined ? undefined : row.expiresAt - clockValue(row.clock),
    ]));
  }
}

function minimizesFailure(commands: readonly Command[]): readonly Command[] {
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

it('agrees with an independent absolute-expiry model across generated command sequences', () => {
  const startSeed = 0x3f72bc41;
  for (let index = 0; index < 64; index++) {
    const seed = startSeed + index;
    const commands = generate(seed, 80);
    try {
      checkModel(commands);
    } catch (cause) {
      const minimized = minimizesFailure(commands);
      throw new Error(`Modifier model seed ${seed}, reduced commands ${JSON.stringify(minimized)}`, { cause });
    }
  }
});
