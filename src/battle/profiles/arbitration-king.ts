import type { EntityProfile } from '../types.js';
import type { BoundEnemyData } from './enemies.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/arbitration-king.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function bindArbitrationKing(data: BoundEnemyData, palms: readonly BoundEnemyData[], closedHands: readonly BoundEnemyData[]): { profiles: EntityProfile[] } {
  return rules.encounter<{ profiles: EntityProfile[] }>('bindArbitrationKing', data, palms, closedHands);
}
