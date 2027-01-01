import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData, WaveOneData } from '../../scene-types.js';
import type { EntityProfile, Step } from '../../types.js';
import declaration from '../rules/hyacine.json' with { type: 'json' };
import gifts from '../rules/poems.json' with { type: 'json' };

type Servant = WaveOneData['servant'];
const rules = compileRules(declaration, gifts);
export const hyacineDefinition = createRuleCharacter(rules);

export function hyacinePassive(data: PlayerData): Step[] {
  return rules.run('hyacinePassive', data);
}

export function hyacineOpening(data: PlayerData): Step[] {
  return rules.run('hyacineOpening', data);
}

export function hyacineProfiles(data: PlayerData, servant: Servant): EntityProfile[] {
  const inputKey = rules.bind(data, servant);
  return rules.run<EntityProfile[]>('hyacineProfiles', data, servant).map(profile => ({ ...profile, inputKey }));
}
