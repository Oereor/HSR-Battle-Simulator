import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const revision = '4103f0e13b67d3ece0d4327384117f8c7ac48285';
const directory = mkdtempSync(join(tmpdir(), 'battle-prototype-audit-'));

const self = { kind: 'self' };
const selected = { kind: 'selected' };
const constant = value => ({ kind: 'literal', value });
const energy = { kind: 'energy' };
const gain = (target, resource, amount) => ({ type: 'resource', target, resource, delta: constant(amount) });
const damage = (target, amount) => ({ type: 'damage', target, amount: constant(amount) });

function fixture({ tasks, modifiers = [], holder = 'actor', variables, initial = ['actor', 'foe'] }) {
  const actor = {
    id: 'actor', kind: 'avatar', team: 'allies', hp: 10, stats: { speed: 1, attack: 4 },
    action: { gauge: 10, initial: 0 }, energy: { value: 0, max: 20 }, skills: ['probe'],
  };
  const foe = { id: 'foe', kind: 'monster', team: 'enemies', hp: 10 };
  const entities = [actor, foe].map(entity => entity.id === holder ? {
    ...entity, modifiers: modifiers.map(({ id }) => id),
  } : entity);
  return {
    initial, entities, modifiers,
    abilities: [{ id: 'probe', tasks, variables }],
    skills: [{ id: 'probe', ability: 'probe', kind: 'skill', target: 'enemy' }],
  };
}

function characterizations(BattleEngine) {
  const launch = config => {
    const engine = new BattleEngine(config);
    engine.run();
    engine.submit({ skill: 'probe', targets: [engine.snapshot().entities.find(entity => entity.team === 'enemies').id] });
    engine.run();
    return engine;
  };

  const dead = launch(fixture({
    holder: 'foe',
    tasks: [damage(selected, 3)],
    modifiers: [{ id: 'interrupt', callbacks: [{
      event: 'actionStarted', tasks: [damage({ kind: 'eventActor' }, 10)],
    }] }],
  }));
  const death = dead.trace().findIndex(event => event.type === 'entityDied' && event.target === 'e1');
  const damageAfterDeath = dead.trace().findIndex(event => event.type === 'damage' && event.actor === 'e1');
  assert.ok(death >= 0 && damageAfterDeath > death);
  assert.equal(dead.snapshot().entities[1].health.hp, 7);
  console.log('A01: actionStarted callback killed the actor before ability start; ability still damaged foe');

  const scope = launch(fixture({
    variables: { power: 1 },
    tasks: [{ type: 'damage', target: selected, amount: { kind: 'var', scope: 'execution', name: 'power' } }],
    modifiers: [{ id: 'override', callbacks: [{
      event: 'abilityStarted',
      tasks: [{ type: 'set', scope: 'execution', name: 'power', value: constant(4) }],
    }] }],
  }));
  assert.equal(scope.snapshot().entities[1].health.hp, 6);
  console.log('A02: callback mutated publishing execution variable power from 1 to 4');

  const lifecycle = launch(fixture({
    tasks: [{ type: 'removeModifier', target: self, modifier: 'watched' }],
    modifiers: [{ id: 'watched', callbacks: [
      { event: 'modifierAdded', tasks: [gain(self, energy, 1)] },
      { event: 'modifierRemoved', tasks: [gain(self, energy, 2)] },
    ] }],
  }));
  assert.equal(lifecycle.trace().filter(event => event.type === 'modifierAdded').length, 0);
  assert.equal(lifecycle.trace().filter(event => event.type === 'modifierRemoved').length, 1);
  assert.equal(lifecycle.snapshot().entities[0].energy.value, 0);
  console.log('A03: initial modifier had no add notification; removed modifier could not perform its own cleanup');

  const teamBP = { kind: 'teamBP' };
  const shared = launch(fixture({
    initial: ['actor', 'actor', 'foe'],
    tasks: [gain({ kind: 'allies', includeSelf: true }, teamBP, 1)],
  }));
  assert.equal(shared.snapshot().teamBP.allies.value, 2);
  assert.equal(shared.trace().filter(event => event.type === 'resourceChanged').length, 2);
  console.log('A04: one team resource task applied twice through two entity aliases of the same pool');

  const unknown = launch(fixture({ tasks: [{ type: 'toString' }, gain(self, energy, 1)] }));
  assert.equal(unknown.snapshot().entities[0].energy.value, 1);
  assert.equal(unknown.diagnostics().length, 0);
  console.log('A05: inherited task handler toString swallowed an unsupported instruction');
}

try {
  writeFileSync(join(directory, 'package.json'), '{"type":"module"}\n');
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', revision, 'src'], { encoding: 'utf8' })
    .trim().split('\n');
  for (const file of files) {
    const source = execFileSync('git', ['show', revision + ':' + file], { encoding: 'utf8' });
    const js = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2023 },
    }).outputText;
    writeFileSync(join(directory, file.slice(4, -3) + '.js'), js);
  }
  const { BattleEngine } = await import(pathToFileURL(join(directory, 'engine.js')).href);
  characterizations(BattleEngine);
} finally {
  rmSync(directory, { recursive: true, force: true });
}
