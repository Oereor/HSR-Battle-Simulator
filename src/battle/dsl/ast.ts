import type { ActionKind, Element, Fact, InsertKind, RequestPriority, SkillCategory } from '../types.js';
import type { StatKey } from '../../stat/types.js';

export type DslBindings = Readonly<Record<string, number>>;
export type Selector =
  | { kind: 'self' | 'selected' | 'actor' | 'target' | 'holder' | 'source' | 'candidate' | 'allies' | 'enemies' }
  | { kind: 'summoner' | 'associated' | 'living' | 'selectable'; of: Selector }
  | { kind: 'union' | 'intersection' | 'difference'; left: Selector; right: Selector }
  | { kind: 'filter'; of: Selector; where: Predicate }
  | { kind: 'sort'; of: Selector; by: Expr; descending?: boolean }
  | { kind: 'take'; of: Selector; count: Expr };
export type Expr = number
  | { kind: 'stat'; stat: StatKey; of: Selector }
  | { kind: 'hp' | 'maxHp' | 'energy' | 'slot'; of: Selector }
  | { kind: 'points' | 'eventAmount' }
  | { kind: 'field' | 'local' | 'param' | 'binding' | 'value'; key: string }
  | { kind: 'counter' | 'stacks'; key: string; of: Selector }
  | { kind: 'add' | 'sub' | 'mul' | 'div' | 'min' | 'max'; left: Expr; right: Expr }
  | { kind: 'trunc'; value: Expr }
  | { kind: 'if'; when: Predicate; then: Expr; else: Expr };
export type Predicate = boolean
  | { kind: 'and' | 'or'; items: readonly Predicate[] }
  | { kind: 'not'; item: Predicate }
  | { kind: 'compare'; op: 'eq' | 'ne' | 'lt' | 'le' | 'gt' | 'ge'; left: Expr; right: Expr }
  | { kind: 'exists' | 'alive' | 'selectable'; of: Selector }
  | { kind: 'same' | 'sameTeam'; left: Selector; right: Selector }
  | { kind: 'has'; key: string; of: Selector }
  | { kind: 'category'; category: SkillCategory }
  | { kind: 'action'; action: ActionKind }
  | { kind: 'skill'; id: string };
export type Immediate =
  | { kind: 'energy' | 'heal' | 'loseHp' | 'adjustHp' | 'advance' | 'delay'; targets: Selector; amount: Expr }
  | { kind: 'points'; amount: Expr }
  | { kind: 'field'; key: string; amount: Expr }
  | { kind: 'counter'; targets: Selector; key: string; amount: Expr; set?: boolean }
  | { kind: 'value'; key: string; amount: Expr; set?: boolean }
  | { kind: 'apply'; targets: Selector; key: string; stacks?: Expr; parent?: boolean }
  | { kind: 'remove'; targets: Selector; key: string; own?: boolean }
  | { kind: 'request'; skill: string; action: InsertKind; key: string; acrossWave: 'retain' | 'cancel';
      priority?: Exclude<RequestPriority, 'phaseChange'>; phase?: 'open' | 'actionEnd' | 'waveEnd';
      target?: Selector; fallback?: 'abort' | 'first' | 'random'; eligible?: Predicate }
  | { kind: 'cancel'; key: string }
  | { kind: 'depart'; targets: Selector }
  | { kind: 'spawn'; id: string; profile: string; slot: number; hp: number; speed: number };
export type Task = Immediate
  | { kind: 'attack'; targets: Selector; element: Element; category?: SkillCategory;
      scaling: { stat: StatKey; multiplier: Expr }; toughness?: Expr; hits?: number }
  | { kind: 'let' | 'set'; key: string; value: Expr }
  | { kind: 'call' | 'template'; id: string; args?: Readonly<Record<string, Expr>> }
  | { kind: 'if'; when: Predicate; then: Tasks; else?: Tasks }
  | { kind: 'repeat'; count: Expr; tasks: Tasks }
  | { kind: 'chance'; probability: Expr; then: Tasks; else?: Tasks }
  | { kind: 'choose'; of: Selector; tasks: Tasks; onEmpty?: Tasks };
export type Tasks = readonly Task[];
export interface Ability { params?: readonly string[]; tasks: Tasks }
export type Trigger = {
  event: Fact['kind']; scope?: 'actor' | 'target' | 'any' | 'instance'; priority?: number;
  when?: Predicate; oncePerAttack?: boolean;
} & ({ timing: 'sync'; tasks: readonly Immediate[] } | { timing: 'steps'; tasks: Tasks });
export interface DslModifier {
  name: string; match: 'holder' | 'source' | 'independent'; reapply: 'replace' | 'refresh' | 'stack';
  pending?: boolean; maxStacks?: number; refresh?: boolean; values?: DslBindings;
  lifetime?: { turns: number; clock: 'source' | 'holder'; boundary: 'start' | 'end'; first: 'current' | 'next' };
  stats?: readonly { stat: StatKey; amount: Expr; aggregation?: import('../../stat/aggregation.js').Aggregation }[];
  triggers?: readonly Trigger[]; onRemove?: readonly Immediate[]; onExpire?: readonly Immediate[];
}
export interface DslSkill {
  id: string; name: string; category: SkillCategory; ability: string; targets?: Selector;
  legal?: Predicate; energyCost?: number; insertOnly?: boolean; random?: boolean; pay?: readonly Immediate[];
}
export interface DslProfile {
  dslVersion: 1; id: string; skills: readonly DslSkill[];
  abilities: Readonly<Record<string, Ability>>; templates?: Readonly<Record<string, Ability>>;
  modifiers?: Readonly<Record<string, DslModifier>>; counters?: DslBindings; triggers?: readonly Trigger[];
}
export interface CompiledProfile { profile: DslProfile; bindings: DslBindings; inputKey: string }
export const limits = { depth: 32, repeat: 256, tasks: 10_000 } as const;
