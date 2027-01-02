import type { EnemyData } from '../scene-types.js';
import type { EntityProfile, Step } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/fallen.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export function fallenOpening(fallen: EnemyData, sprout: EnemyData, summonEventSpeed: number): readonly Step[] {
  return rules.run<readonly Step[]>('fallenOpening', fallen, sprout, summonEventSpeed);
}

export function fallenProfiles(fallen: EnemyData, sprout: EnemyData): readonly EntityProfile[] {
  return rules.profiles('fallenProfiles', fallen, sprout);
}
