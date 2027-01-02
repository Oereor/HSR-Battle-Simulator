import type { EnemyData } from '../scene-types.js';
import type { EntityDefinition, EntityProfile } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/break-wave.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function breakEnemyProfile(data: EnemyData, archer?: EnemyData): EntityProfile {
  return rules.profile('breakEnemyProfile', data, archer);
}

export function breakFirstWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]): { entities: EntityDefinition[]; profiles: EntityProfile[] } {
  return rules.encounter<{ entities: EntityDefinition[]; profiles: EntityProfile[] }>('breakFirstWave', enemies, summons);
}
