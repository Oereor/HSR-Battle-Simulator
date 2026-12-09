import { calculateDamage } from '../damage/calculate.js';
import type { Adjustment, DamageRequest } from '../damage/types.js';
import type { StatBreakdown, StatKey } from '../stat/types.js';
import { bounded, changeHp, entityAt, putEntity } from './state.js';
import type { BattleState, FactInput } from './state.js';
import type { Attack, DamageAdjustment, DamageTrace, EntityProfile, Hit } from './types.js';

function terms(values: readonly (number | undefined)[]): Adjustment[] {
  return values.filter((value): value is number => value !== undefined && value !== 0).map((value) => ({ value }));
}

export function criticalChance(state: BattleState, actor: string, hit: Hit): number {
  if (hit.crit === false) return 0;
  return bounded(readOptional(state, actor, 'crit_rate'), 0, 1);
}

function readOptional(state: BattleState, id: string, key: StatKey): number {
  return entityAt(state.current(), id).definition.stats[key] ? state.view().stat(id, key) : 0;
}

function getDefense(detail: StatBreakdown): DamageRequest['defense'] {
  const { seed } = detail;
  const base = seed.white;
  if (base === undefined) throw new Error(`Missing base DEF for ${detail.ref.entity}`);
  const seededRatio = seed.sources?.filter((source) => source.bucket === 'ratio')
    .reduce((sum, source) => sum + source.value, 0) ?? 0;
  const ratio = detail.contributions.reduce((sum, entry) =>
    sum + (entry.kind === 'resolved' && entry.operation === 'whiteRatio' ? entry.value : 0), seededRatio);
  const flat = detail.value - base * (1 + ratio);
  return { base, flat: terms([flat]), boosts: terms([Math.max(0, ratio)]), reductions: terms([Math.max(0, -ratio)]) };
}

export function resolveHit(
  state: BattleState,
  profiles: ReadonlyMap<string, EntityProfile>,
  attack: Attack,
  hit: Hit,
  target: string,
  attackId: string,
  hitNumber: number,
  didCrit: boolean,
): { readonly detail: DamageTrace; readonly facts: ReturnType<BattleState['commit']>; readonly broke: boolean } {
  const view = state.view();
  const attacker = entityAt(state.current(), attack.actor);
  const defender = entityAt(state.current(), target);
  const reads: StatBreakdown[] = [];
  const read = (entity: string, stat: StatKey) => {
    if (!entityAt(state.current(), entity).definition.stats[stat]) return 0;
    const detail = view.explain({ entity, stat, view: 'effective' });
    reads.push(detail);
    return detail.value;
  };
  const defense = view.explain({ entity: target, stat: 'def', view: 'effective' });
  reads.push(defense);
  const adjustment: DamageAdjustment[] = [];
  for (const entity of view.entities) {
    const hook = entity.hp > 0 ? profiles.get(entity.definition.profile)?.hit : undefined;
    if (hook) adjustment.push(hook({ attack, hit, target }, view, entity.definition.id));
  }
  const originalToughness = defender.toughness;
  const maxToughness = defender.definition.toughness ?? 0;
  const reduction = defender.definition.weaknesses?.includes(attack.element) ? hit.toughness ?? 0 : 0;
  if (!Number.isFinite(reduction) || reduction < 0) throw new Error('Invalid toughness damage');
  const remainingToughness = originalToughness - reduction;
  const tolerance = Number.EPSILON * maxToughness * 4;
  const toughness = remainingToughness <= tolerance ? 0 : remainingToughness;
  const reference = hit.scaling ? read(attack.actor, hit.scaling.stat) * hit.scaling.ratio : 0;
  const elementBoost: StatKey = `${attack.element}_dmg`;
  const broke = originalToughness > 0 && toughness === 0;
  const request: DamageRequest = {
    kind: attack.damageKind ?? 'skill',
    base: { mode: 'evaluated', value: reference + (hit.flat ?? 0) },
    critical: hit.crit === false ? { mode: 'disabled' } : {
      mode: 'normal', didCrit, critRate: read(attack.actor, 'crit_rate'),
      critDamage: read(attack.actor, 'crit_dmg') + (hit.critDamage ?? 0)
        + adjustment.reduce((sum, entry) => sum + (entry.critDamage ?? 0), 0),
    },
    boosts: terms([read(attack.actor, 'all_dmg'), read(attack.actor, elementBoost), hit.boosts,
      ...adjustment.map((entry) => entry.boosts)]),
    effectiveWeaken: 0,
    attackerLevel: attacker.definition.level,
    defense: { ...getDefense(defense), ignores: terms([hit.defenseIgnore, ...adjustment.map((entry) => entry.defenseIgnore)]) },
    resistance: { base: defender.definition.resistances?.[attack.element] ?? 0,
      penetrations: terms([hit.penetration, ...adjustment.map((entry) => entry.penetration)]) },
    vulnerabilities: terms([hit.vulnerabilities, ...adjustment.map((entry) => entry.vulnerabilities)]),
    reductions: terms(adjustment.map((entry) => entry.reductions)),
    toughness: maxToughness === 0 ? 'none' : originalToughness > 0 ? 'unbroken' : 'broken',
  };
  const result = calculateDamage(request);
  const facts = state.commit(attackId, (draft, publish) => {
    const event: FactInput = { kind: 'damage', actor: attack.actor, target, category: attack.category, amount: result.damage };
    putEntity(draft, { ...defender, toughness });
    publish(event);
    if (broke) publish({ kind: 'toughnessBroken', actor: attack.actor, target, category: attack.category });
    changeHp(draft, target, -result.damage, attack.actor, publish);
    if (hit.energyOnHit !== undefined) {
      const entity = entityAt(draft, target);
      const energy = bounded(entity.energy + hit.energyOnHit * (1 + readOptional(state, target, 'sp_rate')), 0,
        entity.definition.energyMax ?? 0);
      if (entity.hp > 0 && energy !== entity.energy) {
        putEntity(draft, { ...entity, energy });
        publish({ kind: 'energyChanged', target, amount: energy - entity.energy });
      }
    }
  });
  return {
    facts, broke, detail: {
      attack: attackId, hit: hitNumber, actor: attack.actor, target, reads, result,
      hpBefore: defender.hp, hpAfter: entityAt(state.current(), target).hp,
      toughnessBefore: originalToughness, toughnessAfter: toughness,
    },
  };
}
