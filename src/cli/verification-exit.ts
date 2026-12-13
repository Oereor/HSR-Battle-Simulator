import type { VerificationReport } from '../battle/verification.js';

type Summary = Pick<VerificationReport, 'counts' | 'joint'> & { interruption?: unknown; status?: string };

export function verificationExitCode(report: Summary, strict = false): number {
  const { counts, joint, interruption, status } = report;
  if (joint === 'incompatible' || counts.mismatched || interruption || status === 'blocked') return 1;
  if (joint === 'incomplete' || joint === 'unresolved') return 2;
  if (strict && (status === 'unavailable' || counts.insufficientEvidence || counts.unsupportedMetric || counts.unaligned)) return 2;
  return 0;
}
