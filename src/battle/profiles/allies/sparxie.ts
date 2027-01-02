import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/sparxie.json' with { type: 'json' };
import library from '../rules/elation.json' with { type: 'json' };

type Build = PlayerData & { readonly ascension?: readonly SkillData[] };
const rules = compileRules(declaration, library);

export const sparxieDefinition = createRuleCharacter(rules);

export function sparxieOpening(data: PlayerData): Step[] {
  return rules.run<Step[]>('sparxieOpening', data);
}

export function sparxieProfile(data: Build): EntityProfile {
  return { ...rules.run<EntityProfile>('sparxieProfile', data), inputKey: rules.bind(data) };
}
