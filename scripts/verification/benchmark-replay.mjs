import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const mib = bytes => Math.round(bytes / 1024 / 1024 * 1000) / 1000;
const round = value => Math.round(value * 1000) / 1000;
const engine = await import('../../dist/headless/index.js');

async function worker(mode) {
  const timings = {};
  const timed = (name, operation) => {
    const start = performance.now();
    const value = operation();
    timings[name] = round(performance.now() - start);
    return value;
  };
  const text = readFileSync(0, 'utf8');
  const replay = timed('parseMs', () => JSON.parse(text));
  const definition = timed('assemblyMs', () => engine.definitionForReplay(replay));
  let timerRuns = 0;
  let maxGap = 0;
  let previous = performance.now();
  const heartbeat = setInterval(() => {
    const now = performance.now();
    maxGap = Math.max(maxGap, now - previous);
    previous = now;
    timerRuns++;
  }, 5);
  const start = performance.now();
  let progressUpdates = 0;
  const runtime = mode === 'async'
    ? await engine.BattleRuntime.replayAsync(definition, replay, { onProgress: () => progressUpdates++ })
    : engine.BattleRuntime.replay(definition, replay);
  timings.replayMs = round(performance.now() - start);
  await new Promise(resolve => setTimeout(resolve, 0));
  clearInterval(heartbeat);
  const snapshot = timed('snapshotMs', () => runtime.snapshot());
  timed('inputAndEndValidationMs', () => {
    if (!isDeepStrictEqual(runtime.exportReplay(), replay)) throw new Error('Re-exported input/end mismatch');
  });
  const history = timed('historyReadMs', () => runtime.history());
  const evidence = timed('randomEvidenceProjectionMs', () => history.filter(entry => entry.kind === 'decision')
    .map(entry => ({ cause: entry.cause, context: entry.context, detail: entry.detail })));
  const checkpoints = timed('checkpointSummariesMs', () => runtime.inspectionCheckpoints());
  const actions = timed('fullActionProjectionMs', () => runtime.actionHistory());
  const projection = new engine.PlaybackProjection(1);
  const nodes = timed('playbackProjectionMs', () => projection.collect(runtime));
  timed('cachedProjectionMs', () => projection.collect(runtime));
  const result = timed('nodeResultMs', () => runtime.nodeResult());
  const report = {
    mode, bytes: Buffer.byteLength(text), inputs: replay.inputs.length, ticks: replay.end,
    traceEntries: history.length, checkpoints: checkpoints.length, actions: actions.length,
    nodes: nodes.length, randomDecisions: evidence.length, timings,
    responsiveness: { intervalMs: 5, timerRuns, maxTimerGapMs: round(maxGap), progressUpdates },
    memory: { heapUsedMiB: mib(process.memoryUsage().heapUsed), rssMiB: mib(process.memoryUsage().rss),
      maxRssMiB: mib(process.resourceUsage().maxRSS * 1024) },
    verified: true,
    parity: { snapshot: digest(snapshot), inputEnd: digest(replay), random: digest(evidence),
      checkpoints: digest(checkpoints), actions: digest(actions), nodes: digest(nodes), result: digest(result) },
  };
  process.stdout.write(JSON.stringify(report));
}

function generate() {
  const runtime = new engine.BattleRuntime(engine.createScenarioDefinition('remembrance-black-echo-moc'));
  const inputs = JSON.parse(readFileSync('tests/fixtures/functional-inputs.json', 'utf8'))['remembrance-black-echo-moc'];
  for (const input of inputs) {
    if (Array.isArray(input) && input[2] === 'immediate') {
      runtime.queueUltimate(input[0], input[1]);
      continue;
    }
    const snapshot = runtime.advance();
    if (!snapshot.window) throw new Error('Synthetic fixture ended before all inputs');
    if (Array.isArray(input)) runtime.queueUltimate(input[0], input[1], snapshot.window.id);
    else runtime.submit(snapshot.window.id, input);
  }
  runtime.advance();
  return JSON.stringify(runtime.exportReplay());
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--worker') return worker(args[1]);
  const inputFlag = args.indexOf('--input');
  const defaultFile = 'test-results/phase4-baseline-f.json';
  const filename = inputFlag >= 0 ? args[inputFlag + 1] : existsSync(defaultFile) ? defaultFile : undefined;
  const generationStart = performance.now();
  const input = filename ? readFileSync(filename, 'utf8') : generate();
  const generationMs = round(performance.now() - generationStart);
  const runs = [];
  for (const mode of ['sync', 'async']) {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--worker', mode], {
      input, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 600_000,
    });
    if (child.status !== 0) throw new Error(`Benchmark ${mode} failed ${child.error?.message ?? child.stderr}`);
    runs.push(JSON.parse(child.stdout));
  }
  if (!isDeepStrictEqual(runs[0].parity, runs[1].parity)) throw new Error('Sync/async execution or projection mismatch');
  process.stdout.write(JSON.stringify({ environment: { node: process.version, platform: platform(), osRelease: release(),
    cpu: cpus()[0]?.model, logicalProcessors: cpus().length },
  source: filename ?? 'regenerated committed synthetic F fixture', generationMs,
  notes: ['Each mode runs in a fresh child process.', 'Runtime input, position and end validation remain enabled.',
    'Sync and async random evidence, end state, inputs, checkpoints and projections must match.',
    'Heap is sampled after projection. maxRSS is process high-water RSS, not peak JavaScript heap.',
    'Node timer responsiveness does not measure browser rendering.'], runs, parityVerified: true }, null, 2) + '\n');
}

await main();
