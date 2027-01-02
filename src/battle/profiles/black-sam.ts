import type { EnemyData } from '../scene-types.js';
import type { EntityDefinition, EntityProfile, Step } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/black-sam.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function blackSamProfiles(boss: EnemyData, sting: EnemyData): EntityProfile[] {
  return rules.profiles('blackSamProfiles', boss, sting);
}

export function blackSamWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]): {
  entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[];
} {
  return rules.encounter<{
  entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[];
}>('blackSamWave', enemies, summons);
}
