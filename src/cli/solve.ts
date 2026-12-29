import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, platform, release } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { currentBattleIdentity, type BattleConfiguration } from '../battle/assemble.js';
import { portableReplayLimits } from '../battle/portable-replay.js';
import { inputFingerprint } from '../battle/replay-identity.js';
import { checkSolverStability, solveBattle } from '../battle/solver.js';
import type { SolverOptions, SolverPrefix, SolverProgress, SolverResult, SolverStability } from '../battle/solver.js';

interface WorkerRequest {
  readonly configuration: BattleConfiguration;
  readonly options: SolverOptions;
  readonly cancellation: SharedArrayBuffer;
  readonly stabilitySeeds: readonly number[];
}

type WorkerMessage =
  | { readonly type: 'progress'; readonly progress: SolverProgress }
  | { readonly type: 'candidate'; readonly result: SolverResult }
  | { readonly type: 'checkpoint'; readonly prefixes: readonly SolverPrefix[] }
  | { readonly type: 'result'; readonly result: SolverResult; readonly stability: readonly SolverStability[];
      readonly memory: Pick<NodeJS.MemoryUsage, 'heapUsed' | 'rss'> & { readonly maxRss: number } };

function send(message: WorkerMessage) { parentPort!.postMessage(message); }

function worker(request: WorkerRequest) {
  const signal = new Int32Array(request.cancellation);
  const cancelled = () => Atomics.load(signal, 0) !== 0;
  let progressTime = -Infinity;
  const result = solveBattle(request.configuration, request.options, {
    cancelled,
    onProgress: progress => {
      if (progress.elapsedMs - progressTime < 500) return;
      progressTime = progress.elapsedMs;
      send({ type: 'progress', progress });
    },
    onCandidate: result => send({ type: 'candidate', result }),
    onCheckpoint: prefixes => send({ type: 'checkpoint', prefixes }),
  });
  const stability: SolverStability[] = [];
  if (result.status === 'solved' && result.best)
    for (const seed of request.stabilitySeeds) {
      if (cancelled()) break;
      stability.push(...checkSolverStability(result.best, [seed], cancelled));
    }
  const { heapUsed, rss } = process.memoryUsage();
  send({ type: 'result', result, stability, memory: { heapUsed, rss, maxRss: process.resourceUsage().maxRSS * 1024 } });
}

function readJson(filename: string): unknown {
  if (statSync(filename).size > portableReplayLimits.bytes) throw new Error('Solver input exceeds the size limit');
  return JSON.parse(readFileSync(filename, 'utf8').replace(/^\uFEFF/, '')) as unknown;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object');
  return value as Record<string, unknown>;
}

function readOptions(filename: string | undefined): { options: SolverOptions; stabilitySeeds: readonly number[] } {
  if (!filename) return { options: {}, stabilitySeeds: [] };
  const { stabilitySeeds = [], ...options } = object(readJson(filename));
  const validKeys = ['targetCycle', 'searchOpening', 'searchSeed', 'budget', 'sample', 'strategy'];
  if (Object.keys(options).some(key => !validKeys.includes(key))) throw new Error('Unknown search option');
  if (options.searchOpening !== undefined && typeof options.searchOpening !== 'boolean')
    throw new Error('searchOpening must be a boolean');
  if (options.budget !== undefined) {
    const budgetKeys = ['ms', 'nodes', 'branches', 'depth', 'frontier', 'prefixBytes', 'rolloutCount'];
    if (Object.keys(object(options.budget)).some(key => !budgetKeys.includes(key))) throw new Error('Unknown search budget');
  }
  if (!Array.isArray(stabilitySeeds) || stabilitySeeds.length > 32 || stabilitySeeds.some(seed =>
    !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff)) throw new Error('Invalid stability seeds');
  return { options: options as SolverOptions, stabilitySeeds: [...new Set<number>(stabilitySeeds)] };
}

function writeAtomic(filename: string, contents: string) {
  const temporary = filename + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temporary, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    renameSync(temporary, filename);
  } finally { rmSync(temporary, { force: true }); }
}

const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';

export async function runSolverCommand(args: readonly string[]) {
  const { values, positionals } = parseArgs({
    args: [...args], allowPositionals: true, options: { out: { type: 'string' },
      options: { type: 'string' }, resume: { type: 'string' } },
  });
  const [filename] = positionals;
  if (!filename || positionals.length !== 1 || !values.out)
    throw new Error('Usage: pnpm battle solve <configuration.json> --out <directory> [--options <search-options.json>] [--resume <checkpoint.json>]');
  const output = resolve(values.out);
  const configuration = readJson(filename) as BattleConfiguration;
  const { options, stabilitySeeds } = readOptions(values.options);
  const identity = currentBattleIdentity(configuration.stage, configuration.party);
  const input = inputFingerprint(configuration);
  let prefixes: readonly SolverPrefix[] = [];
  if (values.resume) {
    const saved = object(readJson(values.resume));
    if (saved.version !== 1 || saved.input !== input || inputFingerprint(saved.identity) !== inputFingerprint(identity) ||
        !Array.isArray(saved.prefixes)) throw new Error('Checkpoint does not match the configuration or battle rules');
    prefixes = saved.prefixes as SolverPrefix[];
  }
  mkdirSync(output, { recursive: true, mode: 0o700 });
  const checkpoint = join(output, 'checkpoint.json');
  const report = join(output, 'report.json');
  const replay = join(output, 'replay.json');
  const axis = join(output, 'operation-axis.txt');
  const verification = join(output, 'independent-verification.json');
  const stabilityFile = join(output, 'stability.json');
  const saveCheckpoint = () => writeAtomic(checkpoint, json({ version: 1, input, identity, prefixes }));
  const saveVictory = (best: NonNullable<SolverResult['best']>) => {
    writeAtomic(replay, json(best.replay));
    writeAtomic(axis, best.axis);
    writeAtomic(verification, json({ verified: true, result: best.result, identity: best.replay.identity,
      inputCount: best.replay.inputs.length, playerInputs: best.playerInputs, randomDecisions: best.replay.random.length,
      waveActionValues: best.waveActionValues, endPosition: best.replay.end }));
  };
  const cancellation = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT);
  const started = performance.now();
  const requestedBudget = Number.isSafeInteger(options.budget?.ms) ? options.budget!.ms! : 30_000;
  let cancelAt: number | undefined;
  const cancel = () => {
    cancelAt ??= performance.now();
    Atomics.store(new Int32Array(cancellation), 0, 1);
  };
  const payload: WorkerRequest = { configuration, options: { ...options, seedPrefixes: prefixes }, cancellation, stabilitySeeds };
  const runner = new Worker(new URL(import.meta.url), { workerData: payload });
  let watchdog: ReturnType<typeof setInterval> | undefined;
  let latest: SolverProgress | undefined;
  let candidate: SolverResult | undefined;
  process.on('SIGINT', cancel);
  if (process.platform === 'win32') process.on('SIGBREAK', cancel);
  try {
    const final = await new Promise<Extract<WorkerMessage, { type: 'result' }>>((accept, reject) => {
      runner.once('error', reject);
      runner.once('exit', code => reject(new Error(`Solver worker exited before reporting a result (${code})`)));
      watchdog = setInterval(() => {
        const now = performance.now();
        const cancelled = cancelAt !== undefined && now - cancelAt >= 5_000;
        if (!cancelled && now - started < requestedBudget + 45_000) return;
        const base = latest ?? {
          nodes: 0, branches: 0, depth: 0, bestWave: 0, bestCycle: 0, pruned: 0,
          unsupported: 0, frontier: prefixes.length, prefixBytes: 0, bestScore: 0,
        };
        const { heapUsed, rss } = process.memoryUsage();
        accept({ type: 'result', result: {
          status: cancelled ? 'cancelled' : candidate?.status ?? 'budget',
          diagnostic: cancelled ? '求解进程在取消后未响应' : '求解进程超过墙钟预算及复验宽限期',
          progress: { ...base, elapsedMs: now - started, phase: 'finished',
            stopReason: cancelled ? 'cancelled-worker' : 'worker-timeout' },
          prefixes, ...(candidate?.best ? { best: candidate.best } : {}),
        }, stability: [], memory: { heapUsed, rss, maxRss: process.resourceUsage().maxRSS * 1024 } });
      }, 250);
      runner.on('message', (message: WorkerMessage) => {
        try {
          switch (message.type) {
            case 'progress': latest = message.progress; process.stderr.write(JSON.stringify(message) + '\n'); break;
            case 'candidate':
              if (message.result.best) {
                candidate = message.result;
                saveVictory(message.result.best);
              }
              break;
            case 'checkpoint': prefixes = message.prefixes; saveCheckpoint(); break;
            case 'result': accept(message); break;
          }
        } catch (error) { reject(error); }
      });
    });
    const { result, stability, memory } = final;
    if (result.prefixes.length || !prefixes.length) prefixes = result.prefixes;
    saveCheckpoint();
    if (result.best) saveVictory(result.best);
    if (result.status === 'solved' && stabilitySeeds.length)
      writeAtomic(stabilityFile, json({ seeds: stabilitySeeds, checked: stability }));
    const files = { report, checkpoint, ...(result.best ? { replay, axis, verification } : {}),
      ...(result.status === 'solved' && stabilitySeeds.length ? { stability: stabilityFile } : {}) };
    const summary = { status: result.status, diagnostic: result.diagnostic, progress: result.progress,
      best: result.best?.result, inputCount: result.best?.replay.inputs.length, playerInputs: result.best?.playerInputs,
      prefixCount: prefixes.length,
      waveActionValues: result.best?.waveActionValues,
      options, stabilitySeeds, stability, memory, identity, files,
      environment: { node: process.version, platform: platform(), osRelease: release(),
        cpu: cpus()[0]?.model, logicalProcessors: cpus().length, workers: 1 } };
    writeAtomic(report, json(summary));
    process.stdout.write(json(summary));
  } finally {
    clearInterval(watchdog);
    process.off('SIGINT', cancel);
    if (process.platform === 'win32') process.off('SIGBREAK', cancel);
    await runner.terminate();
  }
}

if (!isMainThread) worker(workerData as WorkerRequest);
