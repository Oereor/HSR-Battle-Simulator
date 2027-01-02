import type { EnemyData, WaveOneData } from '../scene-types.js';
import type { EntityDefinition, EntityProfile } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/enemies.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export interface BoundEnemyData extends EnemyData {
  readonly occurrenceId?: string;
  readonly profileId?: string;
}

export const enemyProfileId = (data: BoundEnemyData) => data.profileId ?? data.id;

export function enemyDefinition(data: BoundEnemyData, slot: number, id = data.id, summoner?: string,
  generation?: number, summonSource = summoner): EntityDefinition {
  return rules.run<EntityDefinition>('enemyDefinition', data, slot, id, summoner, generation, summonSource);
}

export function brandEnemyProfile(data: EnemyData, partner?: EnemyData, summon?: EnemyData): EntityProfile {
  return rules.profile('brandEnemyProfile', data, partner, summon);
}

export function createEnemyProfiles(data: WaveOneData): readonly EntityProfile[] {
  return rules.profiles('createEnemyProfiles', data);
}
