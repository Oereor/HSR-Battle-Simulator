import { isActive } from './lifecycle.js';
import type { BattleView, Effect, Listener } from './types.js';

export interface EnergyGainRequest {
  readonly origin: 'skill' | 'defeat' | 'hit' | 'external' | 'talent' | 'equipment';
  readonly source?: string;
  readonly affected: string;
  readonly rateOwner?: string;
  readonly amount: number;
  readonly scaling: 'base' | 'fixed' | 'resolved';
  /** Source of a recovery attempt that is independently observable at settlement. */
  readonly recovery?: { readonly effectSource: string; readonly tag?: 'skillRecovery' };
}

export interface EnergyGainTrace extends EnergyGainRequest {
  readonly rate: number;
  readonly requested: number;
}

export interface EnergyRecoverySettlement {
  readonly owner?: string;
  readonly actual: number;
  readonly overflow: number;
}

function active(view: BattleView, id: string) {
  return view.entities.find(e => e.definition.id === id && isActive(e))?.definition;
}

// Instance IDs include the summon generation. Never follow a second ownership link.
export function resolveEnergyOwner(view: BattleView, id: string): string | undefined {
  const unit = active(view, id);
  if (!unit) return;
  const owner = unit.energyOwner === 'summoner'
    ? unit.summoner && active(view, unit.summoner) : unit;
  if (owner && owner.team === unit.team && !owner.energyOwner && (owner.energyMax ?? 0) > 0) return owner.id;
  return undefined;
}

// For effects that select ordinary gauge holders once. Hits use their own target list.
export function teamEnergyTargets(view: BattleView): string[] {
  return view.entities.flatMap(({ definition: { id, team } }) =>
    team === 'ally' && resolveEnergyOwner(view, id) === id ? [id] : []);
}

export function energyGain(view: BattleView, request: EnergyGainRequest): Effect[] {
  if (!Number.isFinite(request.amount) || request.amount < 0 || (!request.recovery && request.amount === 0)) return [];
  const entity = resolveEnergyOwner(view, request.affected) ?? (request.recovery ? active(view, request.affected)?.id : undefined);
  if (!entity) return [];
  const rateOwner = request.rateOwner ?? request.affected;
  const reader = active(view, rateOwner);
  if (request.scaling === 'base' && !reader) return [];
  const rate = request.scaling === 'base' && reader?.stats.sp_rate ? view.stat(rateOwner, 'sp_rate') : 0;
  const amount = request.amount * (1 + rate);
  return [{ kind: 'energy', entity, amount,
    ...(request.source === undefined ? {} : { source: request.source }),
    gain: { ...request, ...(request.scaling === 'base' ? { rateOwner } : {}), rate, requested: amount } }];
}

export function defeatEnergy(amount = 10): Listener {
  if (!Number.isFinite(amount) || amount < 0) throw new Error('Invalid defeatBaseEnergy');
  return { kind: 'entityDied', run(event, view) {
    const { actor, target } = event;
    if (!actor || event.reason === 'summonerDied' || active(view, actor)?.team !== 'ally' ||
        !view.entities.some(e => e.definition.id === target && e.definition.team === 'enemy')) return [];
    return energyGain(view, { origin: 'defeat', source: actor, affected: actor, amount, scaling: 'base' });
  } };
}
