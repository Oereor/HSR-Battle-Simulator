import { describe, expect, it } from 'vitest';
import type { DslProfile } from '../../src/battle/dsl/ast.js';
import { compileProfile, validateProfile } from '../../src/battle/dsl/validation.js';

const skill = { id: 'basic', name: '基本', category: 'basic', ability: 'main' } as const;
const mark = { name: '标记', match: 'holder', reapply: 'refresh', values: { n: 1 } } as const;
const base = { dslVersion: 1, id: 'test', skills: [skill], abilities: { main: { tasks: [] } } } satisfies DslProfile;
const tasks = (...items: unknown[]) => ({ ...base, abilities: { main: { tasks: items } } });

describe('DSL declaration boundary', () => {
  it('freezes isolated, deterministic snapshots including bindings and full semantics', () => {
    const bindings = { x: 1 };
    const read = { kind: 'binding', key: 'x' };
    const a = { kind: 'points', amount: read };
    const b = { kind: 'points', amount: { kind: 'add', left: read, right: 1 } };
    const profile = tasks(a, b);
    const compiled = compileProfile(profile, bindings);
    const copy = JSON.parse(JSON.stringify(profile));
    const reordered = { ...copy, abilities: { main: { tasks: [{ amount: read, kind: 'points' }, b] } } };
    expect(compileProfile(reordered, bindings).inputKey).toBe(compiled.inputKey);
    expect(compileProfile(tasks(b, a), bindings).inputKey).not.toBe(compiled.inputKey);
    expect(compileProfile(profile, { x: 2 }).inputKey).not.toBe(compiled.inputKey);
    expect(Object.isFrozen(compiled.bindings)).toBe(true);
    expect(Object.isFrozen(compiled.profile.abilities.main!.tasks[0])).toBe(true);
    bindings.x = 2;
    read.key = 'new';
    expect(compiled.bindings.x).toBe(1);
    expect(compiled.profile).toEqual(copy);
  });

  it('rejects invalid JSON before reading declared behavior or invoking getters', () => {
    let accessed = false;
    const accessor = { ...base, get skills() { accessed = true; return []; } };
    const cycle: unknown[] = [];
    cycle.push(cycle);
    for (const v of [undefined, -0, NaN, Infinity, 1n, () => 2, new Date(), Array(2), cycle, Symbol()]) {
      expect(validateProfile(tasks({ kind: 'points', amount: v })).ok).toBe(false);
    }
    expect(validateProfile(accessor).ok).toBe(false);
    expect(accessed).toBe(false);
    expect(validateProfile({ ...base, [Symbol()]: true }).ok).toBe(false);
    expect(validateProfile({ ...base, counters: JSON.parse('{"__proto__":1}') }).ok).toBe(false);
  });

  it('rejects unknown fields, operation kinds, invalid literals and unresolved references at the AST path', () => {
    for (const bad of [
      { kind: 'points', amount: 1, typo: true }, { kind: 'unknown' }, { kind: 'energy', amount: 2 },
      { kind: 'apply', targets: { kind: 'self' }, key: 'missing' }, { kind: 'repeat', count: 257, tasks: [] },
      { kind: 'chance', probability: 1.2, then: [] }, { kind: 'template', id: 'unknown' },
      { kind: 'points', amount: { kind: 'binding', key: 'x' } },
      { kind: 'points', amount: { kind: 'counter', of: { kind: 'self' }, key: 'x' } },
      { kind: 'points', amount: { kind: 'stat', of: { kind: 'self' }, stat: 'unknown' } },
      { kind: 'request', skill: 'unknown', key: 'x', action: 'extra', acrossWave: 'retain' },
      { kind: 'heal', targets: { kind: 'candidate' }, amount: 1 },
      { kind: 'heal', targets: { kind: 'actor' }, amount: 1 },
      { kind: 'points', amount: { kind: 'eventAmount' } },
    ]) expect(() => compileProfile(tasks(bad))).toThrow(/test.*abilities\.main\.tasks\[0\]/);
    expect(validateProfile({ ...base, dslVersion: 2 }).ok).toBe(false);
    expect(validateProfile({ ...base, skills: [skill, skill] }).ok).toBe(false);
    expect(validateProfile({ ...base, abilities: {} }).ok).toBe(false);
  });

  it('verifies request fallback compatibility and instance selectors', () => {
    const request = { kind: 'request', skill: 'basic', key: 'x', action: 'extra', acrossWave: 'retain' };
    const target = { kind: 'enemies' };
    const skills = [{ ...skill, targets: target }];
    expect(validateProfile(tasks({ ...request, target })).ok).toBe(false);
    expect(validateProfile({ ...tasks({ ...request, fallback: 'abort' }), skills }).ok).toBe(false);
    expect(validateProfile({ ...tasks({ ...request, fallback: 'abort', target }), skills }).ok).toBe(true);
    expect(validateProfile({ ...tasks({ ...request, fallback: 'random' }), skills }).ok).toBe(true);
    for (const kind of ['holder', 'source']) {
      expect(validateProfile({ ...tasks({ ...request, target: { kind } }), skills }).ok).toBe(false);
    }
    expect(validateProfile({ ...base, modifiers: { mark: { ...mark, pending: true } } }).ok).toBe(true);
    expect(validateProfile({ ...base, modifiers: { mark: { ...mark, pending: 1 } } }).ok).toBe(false);
  });

  it('enforces lexical declarations, call signatures, and cycles including unused templates', () => {
    const declare = { kind: 'let', key: 'v', value: 2 };
    const local = { kind: 'local', key: 'v' };
    const use = { kind: 'points', amount: local };
    const call = { kind: 'template', id: 'f', args: { value: local } };
    const templates = { f: { params: ['value'], tasks: [{ ...use, amount: { kind: 'param', key: 'value' } }] } };
    expect(validateProfile({ ...tasks(declare, call), templates }).ok).toBe(true);
    expect(validateProfile({ ...tasks(declare, call), templates: { f: { params: ['value'], tasks: [use] } } }).ok).toBe(false);
    for (const args of [{}, { value: 1, extra: 2 }]) {
      expect(validateProfile({ ...tasks({ ...call, args }), templates }).ok).toBe(false);
    }
    expect(validateProfile(tasks({ kind: 'if', when: true, then: [declare] }, use)).ok).toBe(false);
    expect(validateProfile(tasks(declare, declare)).ok).toBe(false);
    const loop = { ...base, abilities: { ...base.abilities, unused: { tasks: [{ kind: 'template', id: 'f' }] } },
      templates: { f: { tasks: [{ kind: 'call', id: 'unused' }] } } };
    expect(() => compileProfile(loop)).toThrow(/循环/);
  });

  it('separates synchronous effects and validates instance context across named calls and removal', () => {
    const invoke = { kind: 'call', id: 'react' };
    const trigger = { timing: 'steps', scope: 'instance', event: 'modifierAdded', tasks: [invoke] };
    const write = { kind: 'value', key: 'n', amount: 1 };
    const onRemove = [{ kind: 'heal', targets: { kind: 'target' },
      amount: { kind: 'add', left: { kind: 'eventAmount' }, right: { kind: 'value', key: 'n' } } }];
    const modifier = { ...mark, triggers: [trigger], onRemove };
    const profile = { ...base, abilities: { ...base.abilities, react: { tasks: [write] } }, modifiers: { modifier } };
    expect(validateProfile(profile)).toEqual({ ok: true, errors: [] });
    expect(validateProfile({ ...profile, triggers: [trigger] }).ok).toBe(false);
    expect(validateProfile({ ...profile, skills: [{ ...skill, pay: [invoke] }] }).ok).toBe(false);
    for (const patch of [{ values: {} }, { onRemove: [write] }, { onExpire: [write] },
      { triggers: [{ ...trigger, timing: 'sync' }] }, { triggers: [{ ...trigger, event: 'unknown' }] }]) {
      expect(validateProfile({ ...profile, modifiers: { modifier: { ...modifier, ...patch } } }).ok).toBe(false);
    }
  });
});
