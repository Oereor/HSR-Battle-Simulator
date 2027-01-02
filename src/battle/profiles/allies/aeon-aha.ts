import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/aeon-aha.json' with { type: 'json' };
import library from '../rules/elation.json' with { type: 'json' };

const rules = compileRules(declaration, library);

export const aeonAhaDefinition = createRuleCharacter(rules);

export function aeonTechnique(data: PlayerData): Step[] {
  return rules.run<Step[]>('aeonTechnique', data);
}

export function aeonAhaProfile(data: PlayerData & { readonly ascension?: readonly SkillData[] }): EntityProfile {
  return { ...rules.run<EntityProfile>('aeonAhaProfile', data), inputKey: rules.bind(data) };
}
