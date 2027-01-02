import type { EnemyData } from '../scene-types.js';
import type { EntityDefinition, EntityProfile, Step } from '../types.js';
import type { BoundEnemyData } from './enemies.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/hearse.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function hearseWave(enemies: readonly EnemyData[], summons: readonly EnemyData[]): { entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[] } {
  return rules.encounter<{ entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[] }>('hearseWave', enemies, summons);
}

export function hearseEncounter(main: BoundEnemyData, titan: EnemyData, soul: EnemyData, slot: number,
  proxySlot: number, hpOwner: string, actionFollower: NonNullable<EntityDefinition['actionFollower']>): { entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[] } {
  return rules.encounter<{ entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[] }>('hearseEncounter', main, titan, soul, slot, proxySlot, hpOwner, actionFollower);
}
