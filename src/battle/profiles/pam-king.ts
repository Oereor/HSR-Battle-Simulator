import type { EnemyData } from '../scene-types.js';
import type { EntityDefinition, EntityProfile, Step } from '../types.js';
import { createRuleEnemy } from '../dsl/enemy.js';
import declaration from './rules/enemies/pam-king.json' with { type: 'json' };

const rules = createRuleEnemy(declaration);

export interface EventData { id: number; hp: number; speed: number }

export interface EventSkill { id: number; name: string; params: readonly number[] }

export interface PamEvents {
  order: EventData; helper: EventData;
  basic: EventSkill; enhanced: EventSkill; talent: EventSkill;
}

export function pamKingDecision(phase: number, ai: number, oneMore: boolean): [number, number] {
  return rules.run<[number, number]>('pamKingDecision', phase, ai, oneMore);
}

export function pamKingProfile(data: EnemyData): EntityProfile {
  return rules.profile('pamKingProfile', data);
}

export function pamKingProfiles(boss: EnemyData, nanny: EnemyData, events: PamEvents): EntityProfile[] {
  return rules.profiles('pamKingProfiles', boss, nanny, events);
}

export function pamKingWave(boss: EnemyData, nanny: EnemyData, events: PamEvents, slot = 1): { entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[] } {
  return rules.encounter<{ entities: EntityDefinition[]; profiles: EntityProfile[]; opening: Step[] }>('pamKingWave', boss, nanny, events, slot);
}
