import { compileRules } from '../dsl/rules.js';
import type { PlayerData } from '../scene-types.js';
import type { BattleView, CompoundProgress, Effect, EntityProfile, Step } from '../types.js';
import declaration from './rules/elation.json' with { type: 'json' };

const rules = compileRules(declaration);

export const punchline = declaration.constants.punchline;
export const neutral = declaration.constants.neutral;

export interface Performer {
  readonly actor: string;
  readonly skill: string;
  readonly priority: number;
  readonly last?: boolean;
  readonly permanentCap?: Readonly<Record<number, number>>;
}

export function rankedSpeed(values: readonly number[]): number {
  return rules.run<number>('rankedSpeed', values);
}

export function certifiedBanger(view: BattleView, actor: string): number {
  return rules.run<number>('certifiedBanger', view, actor);
}

export function pointsFor(view: BattleView, progress?: CompoundProgress): number {
  return rules.run<number>('pointsFor', view, progress);
}

export function permanentEcho(view: BattleView, holder: string, amount: number,
  limits: Readonly<Record<number, number>>): Effect {
  return rules.run<Effect>('permanentEcho', view, holder, amount, limits);
}

export function instant(members: readonly Performer[], fixed?: number): Step {
  return rules.run<Step>('instant', members, fixed);
}

export function neutralProfile(members: readonly Performer[]): EntityProfile {
  return { ...rules.run<EntityProfile>('neutralProfile', members), inputKey: rules.bind(members) };
}

export function elationOpening(members: readonly Performer[], base = 80): Step[] {
  return rules.run<Step[]>('elationOpening', members, base);
}

export function performersFor(players: readonly PlayerData[]): Performer[] {
  return rules.run<Performer[]>('performersFor', players);
}
