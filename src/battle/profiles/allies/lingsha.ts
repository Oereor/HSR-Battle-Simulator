import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/lingsha.json' with { type: 'json' };

const rules = compileRules(declaration);

export const lingshaDefinition = createRuleCharacter(rules);

export function lingshaPassive(data: PlayerData): Step[] {
  return rules.run<Step[]>('lingshaPassive', data);
}

export function lingshaOpening(data: PlayerData): Step[] {
  return rules.run<Step[]>('lingshaOpening', data);
}

export function lingshaProfiles(data: PlayerData): EntityProfile[] {
  return rules.run<EntityProfile[]>('lingshaProfiles', data).map(profile => ({ ...profile, inputKey: rules.bind(data) }));
}
