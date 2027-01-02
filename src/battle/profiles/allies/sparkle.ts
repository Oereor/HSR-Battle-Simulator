import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/sparkle.json' with { type: 'json' };

const rules = compileRules(declaration);

export const sparkleDefinition = createRuleCharacter(rules);

export function sparklePassive(data: PlayerData): Step[] {
  return rules.run<Step[]>('sparklePassive', data);
}

export function sparkleOpening(data: PlayerData): Step[] {
  return rules.run<Step[]>('sparkleOpening', data);
}

export function sparkleProfile(data: PlayerData): EntityProfile {
  return { ...rules.run<EntityProfile>('sparkleProfile', data), inputKey: rules.bind(data) };
}
