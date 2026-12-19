import type { SupportDiagnostic } from './build-contract.js';

export type NodeTimeLimit =
  | { readonly kind: 'none' }
  | { readonly kind: 'action-value'; readonly max: number };

export type NodeObjective =
  | { readonly kind: 'complete-waves'; readonly waves: number; readonly timeLimit: NodeTimeLimit }
  | { readonly kind: 'unsupported'; readonly reason: string };

export interface NodeProgress {
  readonly wavesCleared: number;
  /** Cycle boundaries crossed since this node started. The first cycle is cycle zero. */
  readonly cycle: number;
  /** Elapsed action value across all waves, including any time limit reached without another action. */
  readonly actionValue: number;
}

/** Interruption reported by a caller that has stopped driving the runtime. */
export type NodeInterruption = 'cancelled' | 'external';

export type NodeResult = NodeProgress & (
  | { readonly status: 'pending' }
  | { readonly status: 'won' }
  | { readonly status: 'lost'; readonly reason: 'defeat' | 'game-time-limit' }
  | { readonly status: 'stopped'; readonly reason: 'research' | 'action-budget' | 'execution-budget' | NodeInterruption }
  | { readonly status: 'unsupported'; readonly reason: string; readonly diagnostic?: SupportDiagnostic }
);
