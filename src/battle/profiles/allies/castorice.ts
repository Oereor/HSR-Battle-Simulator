import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, ServantData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/castorice.json' with { type: 'json' };
import gifts from '../rules/poems.json' with { type: 'json' };

const rules = compileRules(declaration, gifts);
export const castoriceDefinition = createRuleCharacter(rules);

export function castoriceTechnique(data: PlayerData): Step[] {
  return rules.run('castoriceTechnique', data);
}

export function castoriceEntry(data: PlayerData, servant: ServantData, openingAttack: boolean, worldLevel?: number): Step[] {
  return rules.run('castoriceEntry', data, servant, openingAttack, worldLevel);
}

export function castoriceEntryParts(data: PlayerData, servant: ServantData, openingAttack: boolean, worldLevel?: number):
  readonly import('../../composition.js').OpeningPart[] {
  return rules.run('castoriceEntryParts', data, servant, openingAttack, worldLevel);
}

export function castoriceProfiles(data: PlayerData, servant: ServantData, worldLevel?: number): readonly EntityProfile[] {
  const inputKey = rules.bind(data, servant, worldLevel);
  return rules.run<EntityProfile[]>('castoriceProfiles', data, servant, worldLevel).map(profile => ({ ...profile, inputKey }));
}
