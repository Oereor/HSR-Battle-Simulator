import type { EnemyData } from '../scene-types.js';
import type { EntityProfile } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/elation-enemies.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function elationEnemyProfile(data: EnemyData, child?: EnemyData): EntityProfile {
  return rules.profile('elationEnemyProfile', data, child);
}

export function elationWaveOne(enemies: readonly EnemyData[], summons: readonly EnemyData[]): EntityProfile[] {
  return rules.profiles('elationWaveOne', enemies, summons);
}
