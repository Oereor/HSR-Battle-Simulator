import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { BattleRuntime, createWaveOneDefinition, definitionForReplay, waveOneOpening } from '../dist/headless/index.js';

const { values, positionals } = parseArgs({
  options: {
    'without-hyacine-technique': { type: 'boolean' },
    'reapply-choices': { type: 'boolean' },
    'griffin-first-target': { type: 'string' },
  },
  allowPositionals: true,
});
assert.ok(positionals.length <= 1, 'Provide at most one Inspector replay');
const [recapPath] = positionals;
const withoutTechnique = values['without-hyacine-technique'];
const griffinFirstTarget = values['griffin-first-target'];
const compareInputs = values['reapply-choices'] || withoutTechnique || griffinFirstTarget !== undefined;
assert.ok(!compareInputs || recapPath, 'This comparison needs an Inspector replay for the input choices');
const recap = recapPath ? JSON.parse(readFileSync(recapPath, 'utf8')) : undefined;
const blueprint = recap?.battle ?? recap;
const sourceOpening = blueprint?.opening ?? waveOneOpening();
const opening = withoutTechnique
  ? { ...sourceOpening, techniques: sourceOpening.techniques.filter(t => t.actor !== 'hyacine') }
  : sourceOpening;
const definition = blueprint ? definitionForReplay({ ...blueprint, opening }) : createWaveOneDefinition({ opening });
const battle = recap && !compareInputs
  ? BattleRuntime.replay(definition, blueprint)
  : new BattleRuntime(definition, blueprint ?? { mode: 'seeded', seed: 1 });
const data = JSON.parse(readFileSync(new URL('../src/battle/data/wave-one.json', import.meta.url)));
const phases = {};
const skippedInputs = [];
const extraContinues = [];

function atWindow(kind, actor, origin) {
  const snapshot = battle.advance();
  const { window } = snapshot;
  assert.equal(window?.kind, kind);
  assert.equal(window.actor, actor);
  if (origin) assert.equal(window.origin, origin);
  return snapshot;
}

function select(kind, actor, option, origin) {
  const { window } = atWindow(kind, actor, origin);
  assert.ok(window.options.some(({ id }) => id === option), option);
  battle.submit(window.id, option);
}

function capture(name, snapshot = battle.snapshot(), checkpoint, runtime = battle) {
  const { revision, av, active, window, points, requests } = snapshot;
  const relevant = snapshot.entities.filter(({ definition: entity }) =>
    entity.id === 'hyacine' || entity.profile === 'ica');
  const ids = new Set(relevant.map(({ definition: entity }) => entity.id));
  const held = snapshot.modifiers.filter(({ holder }) => ids.has(holder));
  const entities = relevant.map((entity) => ({
    ...entity,
    stats: runtime.inspect(entity.definition.id, checkpoint),
  }));
  // Attribute effects can name a beneficiary other than their modifier's holder.
  const appliedSources = new Set(entities.flatMap(({ stats }) => stats.flatMap(({ effective }) =>
    effective.contributions.map(({ source }) => source.instanceId))));
  const relevantModifiers = new Set([...held.map(({ id }) => id), ...appliedSources]);
  for (const id of relevantModifiers) {
    const parent = snapshot.modifiers.find((modifier) => modifier.id === id)?.parent;
    if (parent) relevantModifiers.add(parent);
  }
  const related = snapshot.modifiers.filter(({ id, holder }) => !ids.has(holder) && relevantModifiers.has(id));
  const [hyacine, ica] = entities;
  const cumulativeHealing = (hyacine?.counters['ica-healing'] ?? 0)
    + (ica?.counters['ica-healing'] ?? hyacine?.counters['ica-healing-reserve'] ?? 0);
  phases[name] = { revision, av, active, window, points, requests, cumulativeHealing, entities, held, related };
}

function reconstruct() {
  select('enemy', 'griffin', '402301001');
  select('target', 'griffin', 'sparkle');
  select('enemy', 'griffin', '402301002');
  select('skill', 'sparkle', 'skill');
  select('target', 'sparkle', 'archer');
  select('postAction', 'sparkle', 'continue');

  battle.queueUltimate('sparkle', 'ultimate', atWindow('skill', 'archer', 'naturalSkill').window.id);
  select('skill', 'archer', 'skill');
  select('target', 'archer', 'unicorn', 'ordinaryTarget');
  for (let shot = 0; shot < 3; shot++) select('target', 'archer', 'unicorn', 'chainTarget');
  battle.queueUltimate('archer', 'ultimate', atWindow('target', 'archer', 'chainTarget').window.id);
  select('target', 'archer', 'unicorn', 'ultimateTarget');
  select('target', 'archer', 'unicorn', 'chainTarget');
  select('postAction', 'archer', 'continue');

  capture('beforeHyacineSkill', atWindow('skill', 'hyacine', 'naturalSkill'));
  select('skill', 'hyacine', 'skill');
  const afterSkill = atWindow('postAction', 'hyacine', 'postAction');
  capture('afterHyacineSkill', afterSkill);
  battle.queueUltimate('hyacine', 'ultimate', afterSkill.window.id);
  select('postAction', 'hyacine', 'continue');
  capture('afterHyacineUltimate', atWindow('postAction', 'hyacine', 'postAction'));
  select('postAction', 'hyacine', 'continue');

  for (let count = 0; count < 12; count++) {
    const snapshot = battle.advance();
    if (snapshot.window?.kind === 'skill' && snapshot.window.actor === 'cerydra') {
      return snapshot;
    }
    assert.equal(snapshot.window?.kind, 'postAction', JSON.stringify(snapshot.window));
    capture('after:' + snapshot.window.context.action, snapshot);
    battle.submit(snapshot.window.id, 'continue');
  }
  throw new Error('Cerydra pre-action window was not reached');
}

function replayComparison() {
  let changedTarget = false;
  for (const input of blueprint.inputs) {
    // Step boundaries and IDs change with the opening. Reapply semantic choices,
    // including the adjacent second ultimate queued with no input window.
    const window = input.window && advanceRecordedWindow(input.window.kind, input.context.actor);
    if (input.window) {
      assert.equal(window?.kind, input.window.kind, battle.snapshot().diagnostic ?? input.context.actor);
      assert.equal(window?.actor, input.context.actor);
      assert.equal(window?.context.actionKind, input.context.actionKind);
      assert.equal(window?.context.naturalTurn, input.context.naturalTurn);
    }
    if (input.kind === 'ultimate') {
      if (changedTarget && input.actor === 'cerydra' &&
          !battle.ultimateOptions().some(({ actor, skill }) => actor === input.actor && skill === input.skill)) {
        const caster = battle.snapshot().entities.find(({ definition }) => definition.id === input.actor);
        skippedInputs.push({ input, reason: 'ultimate unavailable after changing the griffin target',
          energy: caster.energy, energyMax: caster.definition.energyMax });
      } else {
        battle.queueUltimate(input.actor, input.skill, window?.id);
      }
      continue;
    }
    if (window.kind === 'skill' && window.actor === 'hyacine') capture('beforeHyacineSkill');
    let selected = input.selected;
    if (griffinFirstTarget !== undefined && !changedTarget && window.kind === 'target' && window.actor === 'griffin') {
      selected = griffinFirstTarget;
      changedTarget = true;
    }
    assert.ok(window.options.some(({ id }) => id === selected), selected);
    battle.submit(window.id, selected);
  }
  assert.equal(changedTarget, griffinFirstTarget !== undefined, 'Griffin first target window');
  const terminal = battle.advance();
  if (changedTarget && terminal.window?.kind === 'postAction') advanceRecordedWindow('skill', 'cerydra');
  const prior = phases.beforeHyacineSkill;
  assert.ok(prior, 'Hyacine pre-skill window');
  captureRecapActions(prior.window.context.naturalTurn);
  return battle.snapshot();
}

function advanceRecordedWindow(kind, actor) {
  let window = battle.advance().window;
  while (skippedInputs.length > 0 && window?.kind === 'postAction' &&
         (kind !== 'postAction' || window.actor !== actor)) {
    extraContinues.push({ id: window.id, context: window.context });
    battle.submit(window.id, 'continue');
    window = battle.advance().window;
  }
  return window;
}

function inspectRecap() {
  const terminal = battle.snapshot();
  const hyacineSkill = blueprint.inputs.findIndex(({ kind, context, selected }) =>
    kind === 'choice' && context.naturalActor === 'hyacine' && context.actor === 'hyacine' && selected === 'skill');
  assert.notEqual(hyacineSkill, -1, 'The recorded Hyacine skill was not found');
  const { kind, selected, ...endPosition } = blueprint.inputs[hyacineSkill];
  assert.equal(kind, 'choice');
  assert.equal(selected, 'skill');
  const preSkill = BattleRuntime.replay(definition, {
    ...blueprint,
    inputs: blueprint.inputs.slice(0, hyacineSkill),
    end: endPosition.tick,
    endTrace: endPosition.trace,
    endStatus: 'waiting',
    endPosition,
  });
  capture('beforeHyacineSkill', preSkill.snapshot(), undefined, preSkill);
  captureRecapActions(endPosition.context.naturalTurn);
  return terminal;
}

function captureRecapActions(naturalTurn) {
  for (const action of battle.actionHistory()) {
    if (!action.checkpoint || action.context.naturalTurn !== naturalTurn) continue;
    const saved = battle.checkpoint(action.checkpoint);
    const name = action.kind === 'natural' ? 'afterHyacineSkill'
      : action.kind === 'ultimate' && action.context.actor === 'hyacine' ? 'afterHyacineUltimate'
        : 'after:' + action.id;
    capture(name, saved.snapshot, saved.id);
  }
}

const checkpoint = compareInputs ? replayComparison() : recap ? inspectRecap() : reconstruct();
assert.ok(checkpoint, 'Cerydra pre-action window');
assert.equal(checkpoint.active, 'cerydra');
assert.equal(checkpoint.window.origin, 'naturalSkill');
capture('cerydraBeforeAction', checkpoint);

const actions = battle.actionHistory().map(({ id, kind, label, context, checkpoint: saved }) => ({
  id, kind, label, context, checkpoint: saved,
}));
const trace = battle.history();
const cerydraTurn = checkpoint.window.context.turn;
assert.ok(trace.some(({ kind, context }) => kind === 'turnStarted' &&
  context.actor === 'cerydra' && context.turn === cerydraTurn));
assert.ok(!actions.some(({ context, kind, checkpoint: saved }) =>
  kind === 'natural' && context.turn === cerydraTurn && saved));
const replay = battle.exportReplay();
const restored = BattleRuntime.replay(definition, replay);
assert.deepEqual(restored.snapshot(), checkpoint);
assert.deepEqual(restored.history(), trace);

console.log(JSON.stringify({
  scenario: { id: data.version, version: replay.version, schema: replay.schema, mode: replay.mode, seed: replay.seed },
  path: compareInputs ? 'Diagnostic comparison based on the maintainer replay choices'
    : recap ? 'Maintainer-provided Inspector replay' : 'Seeded reconstruction based on the Archer quantum-break regression',
  ...(compareInputs ? { comparison: { withoutTechnique: Boolean(withoutTechnique), griffinFirstTarget, skippedInputs, extraContinues } } : {}),
  ...(!compareInputs && recap?.observations ? { observationCount: recap.observations.length } : {}),
  build: data.players.find(({ id }) => id === 'hyacine'),
  phases, actions, trace, replay,
}, null, 2));
