import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData } from '../../scene-types.js';
import type { EntityProfile } from '../../types.js';
import declaration from '../rules/seele.json' with { type: 'json' };

const rules = compileRules(declaration);

export const seeleDefinition = createRuleCharacter(rules);

export function seeleProfile(data: PlayerData): EntityProfile {
  return { ...rules.run<EntityProfile>('seeleProfile', data), inputKey: rules.bind(data) };
}
