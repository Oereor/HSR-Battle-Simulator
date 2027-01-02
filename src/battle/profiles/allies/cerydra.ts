import { createRuleCharacter } from '../../dsl/character.js';
import { compileRules } from '../../dsl/rules.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, EntityProfile, Step } from '../../types.js';
import declaration from '../rules/cerydra.json' with { type: 'json' };
import library from '../rules/poems.json' with { type: 'json' };

const rules = compileRules(declaration, library);

export const cerydraDefinition = createRuleCharacter(rules);

export function meritTarget(view: BattleView, source: string): string | undefined {
  return rules.run<string | undefined>('meritTarget', view, source);
}

export function train(view: BattleView, cerydra: PlayerData, target: string, paid = false): Step[] {
  return rules.run<Step[]>('train', view, cerydra, target, paid);
}

export function cerydraPassive(data: PlayerData): Step {
  return rules.run<Step>('cerydraPassive', data);
}

export function cerydraOpening(data: PlayerData, target: string): Step {
  return rules.run<Step>('cerydraOpening', data, target);
}

export function cerydraProfile(cerydra: PlayerData): EntityProfile {
  return { ...rules.run<EntityProfile>('cerydraProfile', cerydra), inputKey: rules.bind(cerydra) };
}
