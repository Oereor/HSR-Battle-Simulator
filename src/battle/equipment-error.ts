import { diagnostic, type SupportDiagnostic } from './build-contract.js';

/** An unresolved replacement at the point of application invalidates this branch. */
export class UnsupportedEquipmentError extends Error {
  readonly diagnostic: SupportDiagnostic;

  constructor(source: string, holder: string, group: string, previous: string | undefined, next: string | undefined) {
    super(`尚未支持不同规格的叠加组替换 ${group} (${previous} / ${next})`);
    this.name = 'UnsupportedEquipmentError';
    this.diagnostic = diagnostic({ key: source }, 'partial', 'MIXED_SUPERIMPOSITION',
      'modifiers[' + holder + '].stacking', group, this.message, '使用相同叠影或移除冲突来源');
  }
}
