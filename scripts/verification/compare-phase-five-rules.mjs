import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assemble, exportPortableReplay, formatOperationAxis, parsePortableReplay, restorePortableReplay } from '../../dist/headless/index.js';
import { windowControl } from '../../dist/headless/battle/input-control.js';

const [oldBuild, oldFile, output, independentFile] = process.argv.slice(2);
if (!oldBuild || !oldFile || !output) {
  throw new Error('Usage: node scripts/verification/compare-phase-five-rules.mjs <old-headless> <old-replay.json> <output-directory> [new-solver-replay.json]');
}
const legacy = await import(pathToFileURL(resolve(oldBuild, 'index.js')).href);
const oldPack = legacy.parsePortableReplay(await readFile(oldFile, 'utf8'));
const previous = legacy.restorePortableReplay(oldPack);
const built = assemble(oldPack.configuration);
if (!built.ok) throw new Error(JSON.stringify(built.diagnostics));
const current = built.value;

function identities(units) {
  return new Map(units.map(unit => [unit.id, unit.enemyOccurrence
    ? [unit.enemyOccurrence, unit.slot, unit.summonGeneration]
    : unit.summoner ? [unit.summoner, unit.profile, unit.slot, unit.summonGeneration, unit.id] : unit.id]));
}

function timing(wave, context, window, actors) {
  return { wave, kind: window?.kind ?? 'no-window', origin: window?.origin, label: window?.label,
    actor: actors.get(window?.actor ?? context.actor) ?? context.actor, skill: context.skill,
    naturalActor: actors.get(context.naturalActor) ?? context.naturalActor,
    actionKind: context.actionKind, hit: context.hit, ...(!window ? { position: context.position } : {}) };
}

const oldHistory = previous.runtime.history();
const oldWindows = new Map(oldHistory.filter(entry => entry.kind === 'window').map(entry => [entry.cause, entry.detail]));
const waveEntries = oldHistory.filter(entry => entry.kind === 'event' && entry.label === 'waveStarted');
const oldActors = identities(previous.runtime.searchProgress().units);
const moves = oldPack.inputs.filter(input => input.kind !== 'continue').map(input => ({
  input,
  timing: timing(waveEntries.findLast(entry => entry.sequence <= input.trace)?.detail.amount ?? 1,
    input.context, oldWindows.get(input.window?.id), oldActors),
  selection: input.kind === 'choice' ? oldActors.get(input.selected) ?? input.selected : undefined,
}));

function reapply(session) {
  const { runtime } = session;
  let index = 0;
  let unavailable;
  while (true) {
    const expected = moves[index];
    const position = runtime.searchPosition();
    if (position.status !== 'running' && position.status !== 'waiting') {
      return { matched: index, ...(expected ? { divergence: { expected, position } } : {}) };
    }
    const pending = position.status === 'waiting' ? runtime.searchWindow() : undefined;
    const context = runtime.searchContext();
    const window = pending?.window;
    const options = expected?.input.kind === 'ultimate' ? runtime.ultimateOptions() : [];
    const candidate = window !== undefined || expected?.input.kind === 'ultimate';
    if (candidate) {
      const progress = runtime.searchProgress();
      const actors = identities(progress.units);
      const here = timing(position.wave, context, window, actors);
      const sameTiming = JSON.stringify(expected?.timing) === JSON.stringify(here);
      if (sameTiming && expected.input.kind === 'ultimate') {
        const { actor, skill } = expected.input;
        if (options.some(entry => entry.actor === actor && entry.skill === skill)) {
          runtime.queueUltimate(actor, skill, window?.id);
          index++;
          unavailable = undefined;
          continue;
        }
        unavailable = { expected, here, av: progress.av, options, action: context.action,
          units: progress.units.filter(unit => unit.team === 'ally').map(({ id, hp, energy, counters }) => ({ id, hp, energy, counters })) };
      }
      if (sameTiming && expected.input.kind === 'choice' && window) {
        const matches = window.options.filter(option =>
          JSON.stringify(actors.get(option.id) ?? option.id) === JSON.stringify(expected.selection));
        if (matches.length === 1) {
          runtime.submit(window.id, matches[0].id);
          index++;
          unavailable = undefined;
          continue;
        }
      }
      if (window && windowControl(window, pending.actor) !== 'player' && window.options.length === 1) {
        runtime.submit(window.id, window.options[0].id);
        continue;
      }
      if (window || (unavailable && context.action !== unavailable.action)) {
        return { matched: index, divergence: unavailable ?? { expected, here, av: progress.av, options: window?.options ?? options } };
      }
    }
    runtime.stepForSearch();
  }
}

function summarize(session) {
  const { runtime, identity } = session;
  const history = runtime.history();
  const checkpoints = runtime.inspectionCheckpoints();
  const clears = history.filter(event => event.kind === 'event' && event.label === 'waveClearing').map(event => event.av);
  const phases = history.filter(event => event.kind === 'event' && event.label === 'phaseStarted')
    .map(event => ({ av: event.av, target: event.detail.target, phase: event.detail.amount }));
  const shieldRemovals = new Set(history.filter(event => event.kind === 'event' &&
    event.label === 'modifierRemoved' && String(event.detail.modifier).includes('nikadory-shield'))
    .map(event => event.context.action + '/' + event.av));
  const breaks = history.filter(event => event.kind === 'event' &&
    event.label === 'fixedDamage' && event.detail.actor === event.detail.target &&
    event.detail.target?.includes('4014012') && shieldRemovals.has(event.context.action + '/' + event.av))
    .map(event => ({ av: event.av, action: event.context.action, actor: event.context.actor, skill: event.context.skill,
      target: event.detail.target }));
  const timeline = [];
  let last = '[]';
  for (const { id, av, action, boundary } of checkpoints) {
    const { modifiers } = runtime.checkpoint(id).snapshot;
    const states = modifiers.filter(modifier => ['nikadory-brave', 'nikadory-shield', 'nikadory-charge'].includes(modifier.key))
      .map(({ key, holder, stacks, damageTaken }) => ({ key, holder, stacks, reduction: damageTaken?.reductions }));
    const encoded = JSON.stringify(states);
    if (last !== encoded) timeline.push({ av, action, boundary, states });
    last = encoded;
  }
  const { units } = runtime.searchProgress();
  return { identity, result: runtime.nodeResult(), phases, breaks, timeline,
    waveActionValues: clears.map((av, index) => av - (clears[index - 1] ?? 0)),
    remaining: units.filter(unit => unit.team === 'enemy' && !unit.hpOwner && unit.hp > 0)
      .map(({ id, hp, maxHp, phase }) => ({ id, hp, maxHp, phase })) };
}

const reapplied = reapply(current);
const newPack = exportPortableReplay(current);
function randomValues({ random }, runtime) {
  const actors = identities(runtime.searchProgress().units);
  const trace = runtime.history().filter(event => event.kind === 'decision');
  return random.map(({ selected, distribution, roll }, index) => ({
    value: { selected: actors.get(selected) ?? selected,
      distribution: distribution.map(({ id, probability }) => [actors.get(id) ?? id, probability]), roll },
    label: trace[index]?.label, av: trace[index]?.av,
  }));
}
const oldRandom = randomValues(oldPack, previous.runtime);
const newRandom = randomValues(newPack, current.runtime);
const randomDivergence = newRandom.findIndex(({ value }, index) => JSON.stringify(value) !== JSON.stringify(oldRandom[index]?.value));
const report = { previous: summarize(previous), reapplied: { ...reapplied, ...summarize(current) },
  random: { previous: oldRandom.length, reapplied: newRandom.length,
    ...(randomDivergence >= 0 ? { divergence: randomDivergence, previousDecision: oldRandom[randomDivergence],
      reappliedDecision: newRandom[randomDivergence] } : {}) } };
if (independentFile) {
  const independent = restorePortableReplay(parsePortableReplay(await readFile(independentFile, 'utf8')));
  report.independent = summarize(independent);
}
await mkdir(output, { recursive: true });
await writeFile(join(output, 'comparison.json'), JSON.stringify(report, null, 2) + '\n');
await writeFile(join(output, 'reapplied-replay.json'), JSON.stringify(newPack) + '\n');
await writeFile(join(output, 'reapplied-axis.txt'), formatOperationAxis(current));
console.log(JSON.stringify({ previous: report.previous.result, reapplied: report.reapplied.result,
  matched: reapplied.matched, divergence: reapplied.divergence?.here, randomDivergence,
  independent: report.independent?.result, output }, null, 2));
