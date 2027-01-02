import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import declaration from '../rules/dan-heng-permansor-terrae.json' with { type: 'json' };
import library from '../rules/poems.json' with { type: 'json' };

const rules = compileRules(declaration, library);

export const danHengPermansorTerraeDefinition = createRuleCharacter(rules);
