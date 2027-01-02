import type { EnemyData, SkillData } from '../scene-types.js';
import type { EntityDefinition, EntityProfile } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/acheron-wave.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function armorBehavior(passive: SkillData): Required<Pick<EntityProfile, 'id' | 'listeners' | 'afterAttack' | 'afterAttackWhileDying'>> {
  return rules.run<Required<Pick<EntityProfile, 'id' | 'listeners' | 'afterAttack' | 'afterAttackWhileDying'>>>('armorBehavior', passive);
}

export function acheronEnemyProfile(data: EnemyData, soldier?: EnemyData): EntityProfile {
  return rules.profile('acheronEnemyProfile', data, soldier);
}

export function acheronFirstWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]): { entities: EntityDefinition[]; profiles: EntityProfile[] } {
  return rules.encounter<{ entities: EntityDefinition[]; profiles: EntityProfile[] }>('acheronFirstWave', enemies, summons);
}
