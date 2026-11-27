import { describe, expect, it } from 'vitest';
import { AdapterError, SourceDocument, type AdapterCode } from '../src/adapter.js';
import { compileBattlePack } from '../src/battle-adapter.js';
import { BattleEngine } from '../src/index.js';

function alpha() {
  return {
    $type: 'Arena',
    phase: 'opening',
    start: ['usher', 'stand'],
    units: [
      { $type: 'Unit', name: 'usher', side: 'allies', health: 12, speed: 10, initiative: 3, moves: ['contact'] },
      { $type: 'Unit', name: 'stand', side: 'enemies', health: 5, moves: [] },
    ],
    moves: [{ $type: 'Move', name: 'contact', kind: 'basic', selection: 'enemy', program: 'prepare' }],
    programs: [
      {
        $type: 'Program',
        name: 'prepare',
        parameters: { support: 2 },
        body: [
          { $type: 'Cue', label: 'Sign open' },
          { $type: 'Call', program: 'deliver', args: {
            impact: { $type: 'Sum', left: { $type: 'Input', name: 'support' }, right: { $type: 'Value', number: 3 } },
          } },
        ],
      },
      {
        $type: 'Program',
        name: 'deliver',
        parameters: { impact: 1 },
        body: [{ $type: 'Use', snippet: 'send', args: { force: { $type: 'Input', name: 'impact' } } }],
      },
    ],
    snippets: [{
      $type: 'Snippet',
      name: 'send',
      inputs: ['force'],
      body: [{ $type: 'Damage', target: { $type: 'Selection' }, amount: { $type: 'Input', name: 'force' } }],
    }],
  };
}

function beta() {
  return {
    $type: 'Arena',
    start: ['speaker', 'marker', 'marker'],
    units: [
      { $type: 'Unit', name: 'speaker', side: 'allies', health: 8, speed: 2, initiative: 2, moves: ['ring'] },
      { $type: 'Unit', name: 'marker', side: 'enemies', health: 2, moves: [] },
    ],
    moves: [{ $type: 'Move', name: 'ring', kind: 'basic', selection: 'none', program: '::second::wave' }],
    programs: [{
      $type: 'Program',
      name: 'wave',
      // Different original source shape using the same task and amount converters.
      enter: [{ $type: 'Heal', target: { $type: 'Source' }, amount: { $type: 'Value', number: 1 } }],
      body: [{ $type: 'Damage', target: { $type: 'Opponents' }, amount: { $type: 'Value', number: 1 } }],
    }],
  };
}

function pack(value: unknown, file = 'authored/arena-a.json', revision = 'v1') {
  return SourceDocument.parse(file, revision, JSON.stringify(value)).at();
}

function assertCompileFailure(value: unknown, code: AdapterCode, pointer: string): void {
  let failure: unknown;
  try {
    compileBattlePack(pack(value));
  } catch (caught) {
    failure = caught;
  }
  expect(failure).toBeInstanceOf(AdapterError);
  expect(failure).toMatchObject({
    diagnostic: { code, source: { pointer, file: 'authored/arena-a.json', revision: 'v1' } },
  });
}

describe('original Arena source to Battle IR', () => {
  it('links nested programs and snippets, runs the IR, and traces the applied damage to source', () => {
    const compiled = compileBattlePack(pack(alpha()), { namespace: ['demo', 'relay'] });
    expect(compiled.config).toMatchObject({
      initial: ['::demo::relay::usher', '::demo::relay::stand'],
      skills: [{ id: '::demo::relay::contact', ability: '::demo::relay::prepare' }],
      abilities: [
        { id: '::demo::relay::prepare', tasks: [{ type: 'triggerAbility', ability: '::demo::relay::deliver' }] },
        { id: '::demo::relay::deliver', tasks: [{ type: 'template', template: '::demo::relay::send' }] },
      ],
      templates: [{
        id: '::demo::relay::send', parameters: ['force'],
        tasks: [{ type: 'damage', target: { kind: 'selected' }, amount: { kind: 'var', scope: 'template', name: 'force' } }],
      }],
    });
    const engine = new BattleEngine(compiled.config);
    expect(engine.run()).toEqual({ kind: 'input', actor: 'e1' });
    engine.submit({ skill: '::demo::relay::contact', targets: ['e2'] });
    expect(engine.run()).toEqual({ kind: 'finished', outcome: 'allies' });
    const damage = engine.trace().find(event => event.type === 'damage');
    expect(damage).toMatchObject({
      actor: 'e1', target: 'e2', abilityId: '::demo::relay::deliver', data: { amount: 5 },
      sourceRef: { file: 'authored/arena-a.json', revision: 'v1', pointer: '/snippets/0/body/0' },
    });

    expect(compiled.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'Call', domain: 'task', source: {
        file: 'authored/arena-a.json', revision: 'v1', pointer: '/programs/0/body/1',
      } }),
      expect.objectContaining({ type: 'Damage', domain: 'task', source: {
        file: 'authored/arena-a.json', revision: 'v1', pointer: '/snippets/0/body/0',
      } }),
      expect.objectContaining({ type: 'Cue', domain: 'task', ignored: 'visual', source: {
        file: 'authored/arena-a.json', revision: 'v1', pointer: '/programs/0/body/0',
      } }),
    ]));
    expect(compiled.records.at(-1)).toMatchObject({ type: 'Arena', source: { pointer: '' } });
  });

  it('uses the same converters in a separately versioned source with group targets and named instances', () => {
    const compiled = compileBattlePack(pack(beta(), 'authored/arena-b.json', 'v9'), { namespace: ['second'] });
    expect(compiled.records.find(record => record.type === 'Damage')).toMatchObject({
      domain: 'task', source: { file: 'authored/arena-b.json', revision: 'v9', pointer: '/programs/0/body/0' },
    });
    expect(compiled.config.abilities[0]).toMatchObject({
      id: '::second::wave', onEnter: [{ type: 'heal' }], tasks: [{ type: 'damage', target: { kind: 'enemies' } }],
    });
    const engine = new BattleEngine(compiled.config);
    expect(engine.run(() => ({ skill: '::second::ring' }))).toEqual({ kind: 'finished', outcome: 'allies' });
    expect(engine.trace().filter(event => event.type === 'damage').map(event => event.target)).toEqual(['e2', 'e3', 'e2', 'e3']);
    expect(engine.snapshot().entities.map(entity => [entity.id, entity.definitionId]))
      .toEqual([['e1', '::second::speaker'], ['e2', '::second::marker'], ['e3', '::second::marker']]);
  });

  it('links an authored preparation program independently of the entry program', () => {
    const source = alpha();
    const withPreparation = (preparation: string) => ({ ...source,
      moves: [{ ...source.moves[0], preparation }],
      programs: [...source.programs, { $type: 'Program', name: 'calibrate', body: [] }],
    });
    const compiled = compileBattlePack(pack(withPreparation('calibrate')), { namespace: ['probe'] });
    expect(compiled.config.skills?.[0]).toMatchObject({
      ability: '::probe::prepare', prepareAbility: '::probe::calibrate',
    });
    const engine = new BattleEngine(compiled.config);
    expect(engine.run(() => ({ skill: '::probe::contact', targets: ['e2'] }))).toEqual({ kind: 'finished', outcome: 'allies' });
    expect(engine.trace().filter(event => event.type === 'abilityStarted')).toMatchObject([
      { abilityId: '::probe::calibrate', abilityStage: 'preparation', sourceRef: { pointer: '/programs/2' } },
      { abilityId: '::probe::prepare', sourceRef: { pointer: '/programs/0' } },
      { abilityId: '::probe::deliver', sourceRef: { pointer: '/programs/1' } },
    ]);
    assertCompileFailure(withPreparation('missing'), 'missing-symbol', '/moves/0/preparation');
  });

  it('rejects dangling references, duplicate declarations, and mismatched parameter bindings', () => {
    const source = alpha();
    assertCompileFailure({ ...source, start: ['absent'] }, 'missing-symbol', '/start/0');
    assertCompileFailure({ ...source, units: [...source.units, source.units[1]] }, 'duplicate-symbol', '/units/2');
    const withPrepareBody = (body: readonly unknown[]) => ({
      ...source, programs: [{ ...source.programs[0], body }, source.programs[1]],
    });
    assertCompileFailure(withPrepareBody([{ $type: 'Call', program: 'deliver', args: {
      'wrong/name': { $type: 'Value', number: 1 },
    } }]), 'invalid-shape', '/programs/0/body/0/args/wrong~1name');
    assertCompileFailure(withPrepareBody([{ $type: 'Use', snippet: 'send', args: {} }]), 'invalid-shape', '/programs/0/body/0/args');
    assertCompileFailure(withPrepareBody([{ $type: 'Heal', target: { $type: 'Source' }, amount: {
      $type: 'Input', name: 'missing',
    } }]), 'missing-parameter', '/programs/0/body/0/amount/name');
    assertCompileFailure({ ...source, snippets: [{ ...source.snippets[0], inputs: ['force', 'force'] }] },
      'invalid-shape', '/snippets/0/inputs/1');
  });

  it('rejects unsupported battle fields and types, including unexpected data on a visual rule', () => {
    const source = beta();
    const withWaveBody = (body: readonly unknown[]) => ({ ...source,
      moves: [{ ...source.moves[0], program: 'wave' }],
      programs: [{ ...source.programs[0], body }],
    });
    assertCompileFailure(withWaveBody([{ $type: 'UnknownCue' }]), 'unsupported-type', '/programs/0/body/0/$type');
    assertCompileFailure(withWaveBody([{ $type: 'Cue', label: 'Step', damage: 4 }]), 'unsupported-field', '/programs/0/body/0/damage');
    assertCompileFailure(withWaveBody([{ $type: 'Damage', target: { $type: 'Opponents', conditional: true }, amount: {
      $type: 'Value', number: 4,
    } }]), 'unsupported-field', '/programs/0/body/0/target/conditional');
  });
});
