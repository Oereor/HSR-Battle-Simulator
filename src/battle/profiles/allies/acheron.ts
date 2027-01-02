import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/acheron.json' with { type: 'json' };

const rules = compileRules(declaration);

export const acheronDefinition = createRuleCharacter(rules);

export function acheronProfile(data: PlayerData): EntityProfile {
  return { ...rules.run<EntityProfile>('acheronProfile', data), inputKey: rules.bind(data) };
}

export function acheronPassive(data: PlayerData): Step[] {
  return rules.run<Step[]>('acheronPassive', data);
}

export function acheronOpening(data: PlayerData): Step[] {
  return rules.run<Step[]>('acheronOpening', data);
}
