import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import declaration from '../rules/remembrance-trailblazer.json' with { type: 'json' };

const rules = compileRules(declaration);

export function remembranceTrailblazerDefinition(avatarId: number) {
  return createRuleCharacter(rules, avatarId);
}
