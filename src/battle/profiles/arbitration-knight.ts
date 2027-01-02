import type { EnemyData } from '../scene-types.js';
import type { EntityProfile } from '../types.js';
import type { BoundEnemyData } from './enemies.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/arbitration-knight.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function dragonfishProfile(data: EnemyData): EntityProfile {
  return rules.profile('dragonfishProfile', data);
}

export function aurumatonProfile(data: EnemyData, child: BoundEnemyData): EntityProfile {
  return rules.profile('aurumatonProfile', data, child);
}

export function shellProfile(data: EnemyData): EntityProfile {
  return rules.profile('shellProfile', data);
}

export function stellaronSamProfile(data: EnemyData): EntityProfile {
  return rules.profile('stellaronSamProfile', data);
}
