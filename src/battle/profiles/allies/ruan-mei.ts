import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import declaration from '../rules/ruan-mei.json' with { type: 'json' };

const rules = compileRules(declaration);

export const ruanMeiDefinition = createRuleCharacter(rules);
