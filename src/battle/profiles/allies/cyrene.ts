import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, ServantData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/cyrene.json' with { type: 'json' };
import gifts from '../rules/poems.json' with { type: 'json' };

const rules = compileRules(declaration, gifts);
export const cyreneDefinition = createRuleCharacter(rules);

export function cyrenePassive(data: PlayerData, servant: ServantData): Step[] {
  return rules.run('cyrenePassive', data, servant);
}

export function cyreneTechnique(data: PlayerData): Step[] {
  return rules.run('cyreneTechnique', data);
}

export function cyreneProfiles(data: PlayerData, servant: ServantData): readonly EntityProfile[] {
  const inputKey = rules.bind(data, servant);
  return rules.run<EntityProfile[]>('cyreneProfiles', data, servant).map(profile => ({ ...profile, inputKey }));
}
