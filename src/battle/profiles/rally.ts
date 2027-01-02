import type { SkillData } from '../scene-types.js';
import type { BattleView, Effect, Listener } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/rally.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function rallyAmount(v: BattleView, target: string): number {
  return rules.run<number>('rallyAmount', v, target);
}

export function clearRally(v: BattleView, target: string): Effect[] {
  return rules.run<Effect[]>('clearRally', v, target);
}

export function rallyListener(owner: string, row: SkillData, offset: number, skill?: string): Listener {
  return rules.run<Listener>('rallyListener', owner, row, offset, skill);
}
