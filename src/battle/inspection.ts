import { whiteStatKeys } from '../stat/types.js';
import type { StatBreakdown, StatKey } from '../stat/types.js';
import type { BattleCheckpoint, BattleView, EntityProfile, EntityState, InputWindow, Lifetime, Modifier } from './types.js';

export interface BattleCheckpointSummary {
  readonly id: string;
  readonly action: string;
  readonly trace: number;
  readonly boundary: BattleCheckpoint['boundary'];
  readonly av: number;
  readonly revision: number;
  readonly window?: Pick<InputWindow, 'id' | 'label' | 'origin'>;
}

export interface InspectedAttribute {
  readonly effective: StatBreakdown;
  readonly white?: number;
  readonly convertible?: number;
  readonly converted?: number;
}

export interface InspectionValue {
  /** Original resolved coefficient. The value below remains the actual stat delta. */
  readonly whiteRatio?: number;
  readonly label: string;
  readonly value: number;
  readonly format?: 'percent' | 'number';
}

export interface InspectionEffect {
  /** Stable effect identity when the projection is backed by a modifier. */
  readonly key?: string;
  readonly dispellable?: false;
  /** Source-scoped coefficients, distinct from applied stat deltas. */
  readonly parameters?: Readonly<Record<string, number>>;
  readonly id: string;
  readonly name: string;
  readonly kind: 'buff' | 'debuff' | 'other';
  readonly source: string;
  readonly holder: string;
  readonly recipients: readonly string[];
  readonly description?: string;
  readonly values?: readonly InspectionValue[];
  readonly stacks?: number;
  readonly lifetime?: Lifetime;
  readonly parent?: string;
  readonly visible?: false;
}

export interface InspectionResource {
  readonly id: string;
  readonly name: string;
  readonly holder: string;
  readonly value: number;
  readonly max?: number;
  readonly description?: string;
  readonly display?: 'integer';
}

export interface InspectionContribution {
  readonly parameters?: readonly {
    readonly modifier: string;
    readonly values: Readonly<Record<string, number>>;
  }[];
  readonly effects?: readonly InspectionEffect[];
  readonly resources?: readonly InspectionResource[];
}

export interface EntityInspection {
  readonly revision: number;
  readonly recoveryMarker?: { readonly ratio: number; readonly available: boolean };
  readonly entity: EntityState;
  readonly attributes: readonly InspectedAttribute[];
  readonly effects: readonly InspectionEffect[];
  readonly resources: readonly InspectionResource[];
}

const numericStats = new Set<StatKey>(whiteStatKeys);

export function inspectAttributes(view: BattleView, entity: EntityState): InspectedAttribute[] {
  const { id, stats } = entity.definition;
  return (Object.keys(stats) as StatKey[]).map((stat) => ({
    effective: view.explain({ entity: id, stat, view: 'effective' }),
    ...(stats[stat]?.white === undefined ? {} : { white: view.stat(id, stat, 'white') }),
    ...(stats[stat]?.mode === 'split' ? {
      convertible: view.stat(id, stat, 'convertible'), converted: view.stat(id, stat, 'converted'),
    } : {}),
  }));
}

function inspectModifier(modifier: Modifier, attributes: readonly InspectedAttribute[]): InspectionEffect {
  const statTerms = attributes.flatMap(({ effective }) => effective.contributions.filter(({ source }) =>
    source.instanceId === modifier.id));
  const damage = modifier.damageTaken;
  const recipients = new Set(modifier.inspection?.recipients ?? [modifier.holder]);
  for (const stat of [...modifier.resolved ?? [], ...modifier.live ?? []]) recipients.add(stat.target.entity);
  const values: InspectionValue[] = statTerms.map(term => ({
    ...(term.kind === 'resolved' && term.operation === 'whiteRatio' ? { whiteRatio: term.value } : {}),
    label: term.target.stat, value: term.amount, format: numericStats.has(term.target.stat) ? 'number' : 'percent',
  }));
  if (damage?.vulnerabilities !== undefined) values.push({ label: '易伤', value: damage.vulnerabilities, format: 'percent' });
  if (damage?.reductions !== undefined) values.push({ label: '免伤', value: damage.reductions, format: 'percent' });
  if (damage?.resistanceBoost !== undefined) values.push({ label: '抗性提高', value: damage.resistanceBoost, format: 'percent' });
  if (damage?.resistanceReduction !== undefined) values.push({ label: '抗性降低', value: damage.resistanceReduction, format: 'percent' });
  if (modifier.hpRecoveryBlockedRatio !== undefined) {
    values.push({ label: '可回复生命上限降低', value: modifier.hpRecoveryBlockedRatio, format: 'percent' });
  }
  const kind = modifier.inspection?.kind ?? (modifier.breakEffect || modifier.blocksAction || modifier.values?.debuff ||
    damage?.vulnerabilities || damage?.resistanceReduction ? 'debuff' :
    damage?.reductions || damage?.resistanceBoost || statTerms.some(({ amount }) => amount > 0) ? 'buff' : 'other');
  return {
    key: modifier.key, ...(modifier.dispellable === false ? { dispellable: false } : {}),
    id: modifier.id, name: modifier.name, source: modifier.source, holder: modifier.holder,
    kind, recipients: [...recipients], ...(values.length ? { values } : {}),
    ...(modifier.inspection?.description === undefined ? {} : { description: modifier.inspection.description }),
    ...(modifier.stacks === undefined ? {} : { stacks: modifier.stacks }),
    ...(modifier.lifetime === undefined ? {} : { lifetime: modifier.lifetime }),
    ...(modifier.parent === undefined ? {} : { parent: modifier.parent }),
    ...(modifier.visible === undefined ? {} : { visible: modifier.visible }),
  };
}

import { canRecover, recoverableHp } from './recovery.js';

export function projectEntityInspection(view: BattleView, entity: EntityState,
  profiles: ReadonlyMap<string, EntityProfile>): EntityInspection {
  const { id, energyMax, panelEnergyMax } = entity.definition;
  const attributes = inspectAttributes(view, entity);
  const effects = new Map<string, InspectionEffect>();
  for (const modifier of view.modifiers) {
    if (modifier.holder !== id && !modifier.inspection?.recipients?.includes(id) &&
      !modifier.resolved?.some(({ target }) => target.entity === id) &&
      !modifier.live?.some(({ target }) => target.entity === id)) continue;
    effects.set(modifier.id, inspectModifier(modifier, attributes));
  }
  const resources: InspectionResource[] = [];
  const cap = recoverableHp(view.modifiers, entity);
  if (cap < entity.maxHp) resources.push({ id: 'recoverable-hp', name: '可回复生命上限', value: cap, holder: id, max: entity.maxHp });
  if (energyMax !== undefined && energyMax > 0) {
    resources.push({ id: 'energy', name: '能量', holder: id, value: entity.energy, max: energyMax });
  } else if (panelEnergyMax !== undefined) {
    resources.push({ id: 'energy-panel', name: '面板能量上限', holder: id, value: panelEnergyMax });
  }
  for (const { definition } of view.entities) {
    const profile = profiles.get(definition.profile);
    if (!profile) continue;
    for (const behavior of [profile, ...profile.behaviors ?? []]) {
      const inspection = behavior.inspection?.(definition.id, id, view);
      if (!inspection) continue;
      for (const effect of inspection.effects ?? []) effects.set(effect.id, effect);
      resources.push(...inspection.resources ?? []);
      for (const { modifier, values } of inspection.parameters ?? []) {
        const effect = effects.get(modifier);
        if (effect?.source === definition.id) effects.set(modifier, { ...effect, parameters: values });
      }
    }
  }
  const rule = view.modifiers.find(m => m.holder === (entity.definition.hpOwner ?? id) && m.repeatRecovery?.originalMaxHp !== undefined)?.repeatRecovery;
  return { revision: view.revision, entity, attributes,
    ...(rule ? { recoveryMarker: { ratio: rule.threshold, available: canRecover(cap, entity.maxHp, rule.threshold) } } : {}),
    effects: [...effects.values()], resources };
}
