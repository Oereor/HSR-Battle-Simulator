import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/pearl.json' with { type: 'json' };
import library from '../rules/elation.json' with { type: 'json' };

type Build = PlayerData & { readonly ascension?: readonly SkillData[] };
const rules = compileRules(declaration, library);

export const pearlDefinition = createRuleCharacter(rules);

export function pearlCaps(data: Build): Readonly<Record<number, number>> {
  return rules.run<Readonly<Record<number, number>>>('pearlCaps', data);
}

export function pearlTechnique(data: Build, target?: string): Step[] {
  return rules.run<Step[]>('pearlTechnique', data, target);
}

export function pearlProfile(data: Build): EntityProfile {
  return { ...rules.run<EntityProfile>('pearlProfile', data), inputKey: rules.bind(data) };
}
