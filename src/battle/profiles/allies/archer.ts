import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/archer.json' with { type: 'json' };

const rules = compileRules(declaration);

export const archerDefinition = createRuleCharacter(rules);

export function archerProfile(data: PlayerData): EntityProfile {
  return { ...rules.run<EntityProfile>('archerProfile', data), inputKey: rules.bind(data) };
}

export function archerPassive(data: PlayerData): Step[] {
  return rules.run<Step[]>('archerPassive', data);
}

export function archerOpening(data: PlayerData): Step[] {
  return rules.run<Step[]>('archerOpening', data);
}
