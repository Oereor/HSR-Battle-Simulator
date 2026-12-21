import { energyGain } from '../energy.js';
import type { StatKey } from '../../stat/types.js';
import { isFormationTarget } from '../formation.js';
import type { PlayerData, SkillData } from '../scene-types.js';
import type { BattleView, Effect, Hit, Skill, SkillCategory, Step } from '../types.js';
import { entity, options, param, skill } from './queries.js';

export function grantEnergy(entityId: string, row: SkillData, source?: string): Step[] {
  const amount = row.energy ?? 0;
  if (amount === 0) return [];
  return [{ kind: 'compute', run: view => energyGain(view, {
    origin: 'skill', affected: entityId, amount, scaling: 'base', ...(source === undefined ? {} : { source }),
  }) }];
}

export function attack(actor: string, row: SkillData, category: SkillCategory, targets: readonly string[],
  options: { readonly ratio?: number; readonly stat?: StatKey; readonly split?: readonly number[];
    readonly aoe?: boolean; readonly boosts?: number } = {}): Extract<Step, { kind: 'attack' }> {
  const ratio = options.ratio ?? param(row, 0);
  const toughness = row.toughness?.[options.aoe === true ? 1 : 0] ?? 0;
  const hits: Hit[] = (options.split ?? [1]).map(part => ({
    targets, scaling: { stat: options.stat ?? 'atk', ratio: ratio * part }, toughness: toughness * part,
    ...(options.boosts === undefined ? {} : { boosts: options.boosts }),
  }));
  if (!row.element) throw new Error(`Missing damage element for skill ${row.id}`);
  return { kind: 'attack', attack: {
    actor, label: row.name ?? String(row.id), category, element: row.element, hits,
    ...(options.aoe ? { presentation: { pattern: 'aoe' as const } } :
      targets.length === 1 && targets[0] ? { presentation: { pattern: 'single' as const, primary: targets[0] } } : {}),
    ...(targets.length === 1 && targets[0] ? { followUpTarget: targets[0] } : {}),
  } };
}

export function basic(data: PlayerData, split?: readonly number[], stat: StatKey = 'atk', bonusEnergy = 0,
  before?: (view: BattleView, actor: string) => readonly Effect[]): Skill {
  const row = skill(data, 'basic');
  return {
    id: 'basic', name: row.name ?? '普攻', category: 'basic', targets: view => options(view, 'enemy'),
    plan: (view, actor, target) => target ? [
      ...(before?.(view, actor) ?? []),
      attack(actor, row, 'basic', [target], split ? { split, stat } : { stat }),
      { kind: 'points', actor, amount: 1 },
      ...grantEnergy(actor, row),
      ...(bonusEnergy > 0 ? [{ kind: 'energy' as const, entity: actor, amount: bonusEnergy }] : []),
    ] : [],
  };
}

export function chooseLivingEnemy(target: string, label: string, run: (target: string, view: BattleView) => Step[]): Step {
  return { kind: 'compute', run: view => {
    const preferred = entity(view, target);
    if (preferred && isFormationTarget(preferred)) return run(target, view);
    if (options(view, 'enemy').length === 0) return [];
    return [{
      kind: 'choose', input: 'random', label,
      options: next => options(next, 'enemy'), select: run,
    }];
  } };
}
