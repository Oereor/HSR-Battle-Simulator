import type { BattleConfiguration } from '../battle/assemble.js';
import type { SolverOptions, SolverProgress, SolverResult } from '../battle/solver.js';
import type { SolverRequest, SolverUpdate } from './solver-worker.js';

export class SolverController {
  private worker: Worker | undefined;
  private cancellation: Int32Array<SharedArrayBuffer> | undefined;
  private deadline: ReturnType<typeof setTimeout> | undefined;
  running = $state(false);
  cancelling = $state(false);
  status = $state<SolverResult['status']>();
  progress = $state.raw<SolverProgress>();
  best = $state.raw<SolverResult['best']>();
  diagnostic = $state('');

  private finish(active: Worker) {
    if (this.worker !== active) return;
    clearTimeout(this.deadline);
    this.deadline = undefined;
    active.terminate();
    this.worker = undefined;
    this.cancellation = undefined;
    this.running = false;
    this.cancelling = false;
  }

  start(configuration: BattleConfiguration, options: SolverOptions) {
    if (this.running) return;
    this.status = undefined;
    this.diagnostic = '';
    this.progress = undefined;
    this.best = undefined;
    try {
      const active = new Worker(new URL('./solver-worker.ts', import.meta.url), { type: 'module' });
      this.worker = active;
      this.running = true;
      active.onmessage = ({ data }: MessageEvent<SolverUpdate>) => {
        if (this.worker !== active) return;
        switch (data.kind) {
          case 'progress': this.progress = data.progress; break;
          case 'candidate': this.best = data.best; break;
          case 'result':
            this.progress = data.result.progress;
            this.best = data.result.best ?? this.best;
            this.diagnostic = data.result.diagnostic ?? '';
            this.status = data.result.status;
            this.finish(active);
            break;
          case 'error':
            this.status = 'execution-failed';
            this.diagnostic = data.diagnostic;
            this.finish(active);
            break;
        }
      };
      active.onerror = event => {
        if (this.worker !== active) return;
        this.status = 'execution-failed';
        this.diagnostic = event.message;
        this.finish(active);
      };
      this.cancellation = globalThis.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined'
        ? new Int32Array(new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT)) : undefined;
      const request: SolverRequest = {
        configuration: $state.snapshot(configuration) as BattleConfiguration,
        options,
        ...(this.cancellation ? { cancel: this.cancellation.buffer } : {}),
      };
      active.postMessage(request);
      this.deadline = setTimeout(() => {
        this.status = !this.best ? 'budget' : options.targetCycle === undefined || this.best.result.cycle <= options.targetCycle
          ? 'solved' : 'ordinary-win';
        this.diagnostic = '求解进程超过墙钟预算及复验宽限期';
        this.finish(active);
      }, (options.budget?.ms ?? 30_000) + 45_000);
    } catch (error) {
      this.dispose();
      this.status = 'execution-failed';
      this.diagnostic = error instanceof Error ? error.message : String(error);
    }
  }

  cancel() {
    const active = this.worker;
    if (!active) return;
    if (this.cancellation) {
      Atomics.store(this.cancellation, 0, 1);
      this.cancelling = true;
      clearTimeout(this.deadline);
      this.deadline = setTimeout(() => {
        this.finish(active);
        this.status = 'cancelled';
      }, 5_000);
      return;
    }
    this.finish(active);
    this.status = 'cancelled';
  }

  dispose() { if (this.worker) this.finish(this.worker); }
}
