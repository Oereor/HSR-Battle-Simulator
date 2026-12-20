import type { BattleConfiguration } from '../battle/assemble.js';
import { solveBattle } from '../battle/solver.js';
import type { SolverOptions, SolverProgress, SolverResult } from '../battle/solver.js';

export interface SolverRequest {
  readonly configuration: BattleConfiguration;
  readonly options: SolverOptions;
  readonly cancel?: SharedArrayBuffer;
}

export type SolverUpdate =
  | { readonly kind: 'progress'; readonly progress: SolverProgress }
  | { readonly kind: 'candidate'; readonly best: NonNullable<SolverResult['best']> }
  | { readonly kind: 'result'; readonly result: Pick<SolverResult, 'status' | 'progress' | 'best' | 'diagnostic'> }
  | { readonly kind: 'error'; readonly diagnostic: string };

function send(update: SolverUpdate) { self.postMessage(update); }

self.onmessage = ({ data }: MessageEvent<SolverRequest>) => {
  try {
    const control = data.cancel && new Int32Array(data.cancel);
    let lastUpdate = -Infinity;
    const { status, progress, best, diagnostic } = solveBattle(data.configuration, data.options, {
      cancelled: () => !!control && Atomics.load(control, 0) !== 0,
      onProgress: progress => {
        if (progress.elapsedMs - lastUpdate < 250) return;
        lastUpdate = progress.elapsedMs;
        send({ kind: 'progress', progress });
      },
      onCandidate: result => { if (result.best) send({ kind: 'candidate', best: result.best }); },
    });
    send({ kind: 'result', result: { status, progress, ...(best ? { best } : {}), ...(diagnostic ? { diagnostic } : {}) } });
  } catch (error) { send({ kind: 'error', diagnostic: error instanceof Error ? error.message : String(error) }); }
};
