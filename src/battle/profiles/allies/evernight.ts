import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, ServantData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/evernight.json' with { type: 'json' };
import gifts from '../rules/poems.json' with { type: 'json' };

const rules = compileRules(declaration, gifts);
export const evernightDefinition = createRuleCharacter(rules);

export function evernightPassive(data: PlayerData, servant: ServantData): readonly Step[] {
  return rules.run('evernightPassive', data, servant);
}

export function evernightEntryParts(data: PlayerData, servant: ServantData): readonly import('../../composition.js').OpeningPart[] {
  return rules.run('evernightEntryParts', data, servant);
}

export function evernightTechnique(data: PlayerData): readonly Step[] {
  return rules.run('evernightTechnique', data);
}

export function evernightProfiles(data: PlayerData, servant: ServantData): readonly EntityProfile[] {
  const inputKey = rules.bind(data, servant);
  return rules.run<EntityProfile[]>('evernightProfiles', data, servant).map(profile => ({ ...profile, inputKey }));
}
