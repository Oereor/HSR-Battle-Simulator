import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import declaration from '../rules/harmony-trailblazer.json' with { type: 'json' };

const rules = compileRules(declaration);

export const harmonyTrailblazerDefinition = createRuleCharacter(rules);
