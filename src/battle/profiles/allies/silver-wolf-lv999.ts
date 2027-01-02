import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/silver-wolf-lv999.json' with { type: 'json' };
import library from '../rules/elation.json' with { type: 'json' };

const rules = compileRules(declaration, library);

export const silverWolfLv999Definition = createRuleCharacter(rules);

export function silverWolf(data: PlayerData & { readonly ascension?: readonly SkillData[] }): EntityProfile {
  return { ...rules.run<EntityProfile>('silverWolf', data), inputKey: rules.bind(data) };
}

export function silverTechnique(data:PlayerData):Step[] {
  return rules.run<Step[]>('silverTechnique', data);
}

export function silverPassive(data:PlayerData):Step[] {
  return rules.run<Step[]>('silverPassive', data);
}
