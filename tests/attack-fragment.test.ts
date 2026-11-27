import { describe, expect, it } from 'vitest';
import { BattleEngine, compileAttackFragment, compileTaskTemplateFragment, SourceDocument, TaskTemplateSourceScope, type AttackFragmentBindings } from '../src/index.js';

const alias = (Alias: string) => ({ $type: 'RPG.GameCore.TargetAlias', Alias });
const fixed = (Value: number) => ({ IsDynamic: false, FixedValue: { Value } });
const raw = { $type: 'RPG.GameCore.DamageByAttackProperty', TargetType: alias('Picked'), AttackProperty: {
  $type: 'RPG.GameCore.AttackData', DamageType: { DamageType: 'Copper' }, DamagePercentage: fixed(2),
} };
const bindings: AttackFragmentBindings = {
  policy: 'projectAttack', elements: new Map([['Copper', 'copper']]), categories: new Map([['Reactive', 'reaction']]),
  targetAliases: { Picked: { kind: 'selected' }, Relay: { kind: 'entity', id: 'e2' } },
};
const source = (data: unknown) => SourceDocument.parse('original/damage.json', 'v2', JSON.stringify({ Task: data })).at('/Task');
const literal = (value: number) => ({ kind: 'literal', value }) as const;
const entities = [
  { id: 'sender', kind: 'avatar', team: 'allies', hp: 50, stats: { attack: 3 }, modifiers: ['sender-bonus'] },
  { id: 'relay', kind: 'avatar', team: 'allies', hp: 50, stats: { attack: 9 }, energy: { value: 0, max: 10 }, modifiers: ['relay-bonus'] },
  { id: 'stand', kind: 'monster', team: 'enemies', hp: 50, toughness: 8, stats: { defense: 2 }, weaknesses: ['copper'], modifiers: ['listener'] },
] as const;

describe('bound attack fragments', () => {
  it('settles the presence of a distinct attacker, damage hooks and inline toughness', () => {
    const input = source({ ...raw, OverrideAttacker: alias('Relay'), AttackProperty: {
      ...raw.AttackProperty, AttackType: 'Reactive', StanceValue: fixed(3),
    } });
    const converted = compileAttackFragment(input, { ...bindings, stance: 'projectToughness' });
    expect(converted.status).toBe('converted');
    if (converted.status !== 'converted') throw new Error('Expected converted attack');
    expect(converted.records.map(record => record.source.pointer)).toEqual([
      '/Task/AttackProperty', '/Task/TargetType', '/Task/OverrideAttacker', '/Task',
    ]);
    const engine = new BattleEngine({
      entities, initial: ['sender', 'relay', 'stand'], abilities: [{ id: 'dispatch', tasks: [converted.value] }],
      modifiers: [
        { id: 'sender-bonus', damageHooks: [{ as: 'attacker', adjustment: { kind: 'add', value: literal(99) } }] },
        { id: 'relay-bonus', damageHooks: [{ as: 'attacker', adjustment: { kind: 'add', value: literal(2) } }] },
        { id: 'listener', callbacks: [{ event: 'damage', when: { kind: 'event', ids: { attacker: 'e2' } }, tasks: [
          { type: 'resource', resource: { kind: 'energy' }, target: { kind: 'eventAttacker' }, delta: literal(1) },
        ] }] },
      ],
    });
    engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'dispatch', targets: ['e3'] });
    expect(engine.run().kind).toBe('stalled');
    const trace = engine.trace();
    expect(trace.find(event => event.type === 'damageProposed')).toMatchObject({ actor: 'e1', attacker: 'e2', target: 'e3', data: { amount: 16 } });
    expect(trace.find(event => event.type === 'damage')).toMatchObject({ sourceRef: input.source, data: { amount: 18, element: 'copper' } });
    expect(trace.find(event => event.type === 'receivedAttack')).toMatchObject({ actor: 'e1', attacker: 'e2', target: 'e3' });
    expect(engine.snapshot().entities[2]?.toughness?.value).toBe(5);
    expect(engine.snapshot().entities[1]?.energy?.value).toBe(1);
  });

  it('uses a named caller scope within a linked template without leaking its attack context', () => {
    const data = { ...raw, AttackProperty: { ...raw.AttackProperty, DamagePercentage: { IsDynamic: true,
      PostfixExpr: { OpCodes: 'AQAAAAUR', FixedValues: [{ Value: 2 }], DynamicHashes: [12] },
    } } };
    const document = SourceDocument.parse('original/template.json', 'v2', JSON.stringify({
      Call: { $type: 'RPG.GameCore.IncludeTaskListTemplate', Name: 'strike' }, TaskListTemplate: [{ Name: 'strike', TaskList: [data] }],
    }));
    const template = compileTaskTemplateFragment(document.at('/Call'), new TaskTemplateSourceScope([document.at('/TaskListTemplate')]), {
      targetAliases: bindings.targetAliases!, attacks: { ...bindings, postfix: { division: 'candidate' },
        parameters: new Map([[12, { scope: 'execution', name: 'power' }]]) },
    });
    const engine = new BattleEngine({ entities: entities.map(({ modifiers: _drop, ...entity }) => entity),
      initial: ['sender', 'relay', 'stand'], templates: template.templates,
      abilities: [{ id: 'dispatch', variables: { power: 6 }, tasks: [
        template.call, { type: 'damage', target: { kind: 'selected' }, amount: literal(1) },
      ] }],
    });
    engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'dispatch', targets: ['e3'] });
    expect(engine.run().kind).toBe('stalled');
    const damage = engine.trace().filter(event => event.type === 'damage');
    expect(damage.map(event => [event.data.amount, event.attacker])).toEqual([[7, 'e1'], [1, undefined]]);
    expect(damage[0]?.template).toMatchObject({ definition: { pointer: '/TaskListTemplate/0' }, call: { pointer: '/Call' } });
  });

  it('preserves the triggering attacker for a callback without attributing independent damage to it', () => {
    const stand = { ...entities[2], stats: { attack: 4, defense: 2 } };
    const sender = { kind: 'entity', id: 'e1' } as const;
    const selected = { kind: 'selected' } as const;
    const engine = new BattleEngine({
      entities: [{ ...entities[0], modifiers: [] }, { ...entities[1], modifiers: [] }, stand], initial: ['sender', 'relay', 'stand'],
      abilities: [
        { id: 'dispatch', tasks: [{ type: 'attack', target: selected, attacker: { kind: 'entity', id: 'e2' }, hits: [{ power: literal(1) }] }] },
        { id: 'reply', tasks: [{ type: 'damage', target: selected, amount: literal(2) },
          { type: 'attack', target: selected, hits: [{ power: literal(1) }] }] },
      ],
      modifiers: [{ id: 'listener', callbacks: [
        { event: 'damage', when: { kind: 'event', ids: { attacker: 'e2' } }, tasks: [
          { type: 'resource', resource: { kind: 'energy' }, target: { kind: 'eventAttacker' }, delta: literal(1) },
          { type: 'damage', target: sender, amount: literal(1) },
          { type: 'triggerAbility', ability: 'reply', targets: sender },
        ] },
        { event: 'attackStarted', when: { kind: 'event', ids: { attacker: 'e3' } }, tasks: [
          { type: 'if', predicate: { kind: 'hasTarget', target: { kind: 'hitTarget' } },
            then: [{ type: 'setPhase', phase: 'stale' }], else: [{ type: 'setPhase', phase: 'fresh' }] },
        ] },
      ] }],
    });
    engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'dispatch', targets: ['e3'] });
    expect(engine.run().kind).toBe('stalled');
    const trace = engine.trace();
    const damages = trace.filter(event => event.type === 'damage');
    expect(damages.map(event => [event.actor, event.attacker, event.data.amount])).toEqual([
      ['e1', 'e2', 7], ['e3', undefined, 1], ['e3', undefined, 2], ['e3', 'e3', 4],
    ]);
    const starts = trace.filter(event => event.type === 'attackStarted');
    expect(starts[1]).toMatchObject({ actor: 'e3', attacker: 'e3' });
    expect(starts[1]).not.toHaveProperty('hitId');
    expect(engine.snapshot().phase).toBe('fresh');
    expect(engine.snapshot().entities[1]?.energy?.value).toBe(1);
  });

  it.each([
    [raw, {}, 'unsupported-field', '/Task/AttackProperty'],
    [raw, { ...bindings, elements: new Map() }, 'unsupported-field', '/Task/AttackProperty/DamageType/DamageType'],
    [{ ...raw, CanTriggerLastKill: true }, bindings, 'unsupported-field', '/Task/CanTriggerLastKill'],
    [{ ...raw, AttackProperty: { ...raw.AttackProperty, AttackType: 'Unknown' } }, bindings, 'unsupported-field', '/Task/AttackProperty/AttackType'],
    [{ ...raw, AttackProperty: { ...raw.AttackProperty, FormulaType: 'ByBreakDamage' } }, bindings, 'unsupported-field', '/Task/AttackProperty/FormulaType'],
    [{ ...raw, AttackProperty: { ...raw.AttackProperty, StanceValue: fixed(2) } }, bindings, 'unsupported-field', '/Task/AttackProperty/StanceValue'],
    [{ ...raw, AttackProperty: { ...raw.AttackProperty, DamagePercentage: fixed(-1) } }, bindings,
      'invalid-shape', '/Task/AttackProperty/DamagePercentage/FixedValue/Value'],
    [{ ...raw, AttackProperty: { ...raw.AttackProperty, DamagePercentage: { IsDynamic: true,
      PostfixExpr: { OpCodes: 'AAAOEQ==', FixedValues: [{ Value: 1 }], DynamicHashes: [] },
    } } }, { ...bindings, postfix: { negation: 'candidate' } }, 'invalid-shape', '/Task/AttackProperty/DamagePercentage/PostfixExpr/OpCodes'],
  ] as const)('rejects missing policy and unhandled source fields at their own locations %#', (data, options, code, pointer) => {
    expect(() => compileAttackFragment(source(data), options)).toThrow(expect.objectContaining({
      diagnostic: expect.objectContaining({ code, source: expect.objectContaining({ pointer }) }),
    }));
  });

  it('rejects multiple selected attackers before committing an attack', () => {
    const converted = compileAttackFragment(source({ ...raw, OverrideAttacker: alias('Relay') }),
      { ...bindings, targetAliases: { ...bindings.targetAliases, Relay: { kind: 'allies', includeSelf: true } } });
    if (converted.status !== 'converted') throw new Error('Expected converted attack');
    const engine = new BattleEngine({ entities: entities.map(({ modifiers: _drop, ...entity }) => entity),
      initial: ['sender', 'relay', 'stand'], abilities: [{ id: 'dispatch', tasks: [converted.value] }],
    });
    engine.request({ actor: 'e1', kind: 'insertAbility', ability: 'dispatch', targets: ['e3'] });
    expect(() => engine.run()).toThrow(/Expected exactly one target, got 2/);
    expect(engine.trace().find(event => event.type === 'attackStarted')).toBeUndefined();
    expect(engine.snapshot().entities[2]?.health?.hp).toBe(50);
  });

  it('can select the resolved attacker as a target in the new attack context', () => {
    const converted = compileAttackFragment(source({ ...raw, OverrideAttacker: alias('Relay') }),
      { ...bindings, targetAliases: { ...bindings.targetAliases, Picked: { kind: 'attacker' } } });
    if (converted.status !== 'converted') throw new Error('Expected converted attack');
    const engine = new BattleEngine({ entities: entities.map(({ modifiers: _drop, ...entity }) => entity),
      initial: ['sender', 'relay', 'stand'], abilities: [{ id: 'dispatch', tasks: [converted.value] }],
    });
    engine.request({ kind: 'insertAbility', actor: 'e1', ability: 'dispatch', targets: ['e3'] });
    expect(engine.run().kind).toBe('stalled');
    expect(engine.trace().find(event => event.type === 'damage')).toMatchObject({ actor: 'e1', attacker: 'e2', target: 'e2', data: { amount: 18 } });
  });

  it('requires own data options to enable candidate opcodes through the attack and template adapters', () => {
    const data = { ...raw, AttackProperty: { ...raw.AttackProperty, DamagePercentage: { IsDynamic: true,
      PostfixExpr: { OpCodes: 'AAAAAQUR', FixedValues: [{ Value: 2 }, { Value: 1 }], DynamicHashes: [] },
    } } };
    const option = { division: 'candidate' } as const;
    const inherited = Object.assign(Object.create({ postfix: option }), bindings);
    let accesses = 0;
    const computed = { ...bindings, get postfix() { accesses++; return option; } };
    for (const config of [inherited, computed]) {
      expect(() => compileAttackFragment(source(data), config)).toThrow(expect.objectContaining({
        diagnostic: expect.objectContaining({ code: 'unsupported-opcode', byteOffset: 4 }),
      }));
    }
    const document = SourceDocument.parse('original/template.json', 'v2', JSON.stringify({
      Call: { $type: 'RPG.GameCore.IncludeTaskListTemplate', Name: 'strike' }, TaskListTemplate: [{ Name: 'strike', TaskList: [data] }],
    }));
    const scope = new TaskTemplateSourceScope([document.at('/TaskListTemplate')]);
    const attackOptions = { ...bindings, postfix: option };
    const inheritedTemplate = Object.assign(Object.create({ attacks: attackOptions }), { targetAliases: bindings.targetAliases });
    const computedTemplate = { targetAliases: bindings.targetAliases!, get attacks() { accesses++; return attackOptions; } };
    for (const config of [inheritedTemplate, computedTemplate]) {
      expect(() => compileTaskTemplateFragment(document.at('/Call'), scope, config)).toThrow(/explicit project attack policy/);
    }
    expect(accesses).toBe(0);
  });
});
