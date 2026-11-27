import type { ResourceLedger } from './resources.js';
import type { Evaluators } from './runtime.js';
import type { RequestKind } from './scheduler.js';
import type { ActionInput, EntityId, EntityInstance, Flag, LegalAction, SkillDefinition } from './model.js';

interface ActionRead {
  readonly entity: (id: EntityId) => EntityInstance;
  readonly entities: () => Iterable<EntityInstance>;
  readonly available: (id: EntityId) => boolean;
  readonly flag: (id: EntityId, flag: Flag) => boolean;
}

/** Legality and quotes are deterministic reads. Resolving a quote never reserves or spends a pool. */
export class ActionRules {
  constructor(
    private readonly skills: ReadonlyMap<string, SkillDefinition>,
    private readonly read: ActionRead,
    private readonly evaluate: Evaluators,
    private readonly ledger: ResourceLedger,
  ) {}

  private targetEligible(actor: EntityId, target: EntityId, mode: NonNullable<SkillDefinition['target']>): boolean {
    if (!this.read.available(target) || mode === 'none') return false;
    return mode === 'any' || (this.read.entity(target).team === this.read.entity(actor).team) === (mode === 'ally');
  }

  normalize(targets: readonly EntityId[]): EntityId[] {
    if (targets.length < 3) return [...targets];
    const positions = new Map([...this.read.entities()].map((entity, i) => [entity.id, i]));
    return [targets[0]!, ...targets.slice(1).sort((a, b) => (positions.get(a) ?? 0) - (positions.get(b) ?? 0))];
  }

  costs(skill: SkillDefinition, actor: EntityId, targets: readonly EntityId[]) {
    const ctx = { identity: { actor, targets: this.normalize(targets) } };
    const override = skill.costOverrides?.find(rule => this.evaluate.predicate(rule.when, ctx));
    return (override?.costs ?? skill.costs)?.map(alternative => alternative.map(({ resource, amount, payer }) => {
      const resolved = payer === 'primary' ? targets[0] : actor;
      if (resolved === undefined) throw new Error('Primary target required for skill payment');
      return { resource, payer: resolved, amount: typeof amount === 'number' ? amount : this.evaluate.number(amount, ctx) };
    }));
  }

  private actorError(actor: EntityId, id: string, kind: RequestKind): string | undefined {
    if (!this.read.available(actor)) return 'Actor is unavailable';
    if (this.read.flag(actor, 'noAction')) return 'Actor cannot act';
    const skill = this.skills.get(id);
    if (!skill || !this.read.entity(actor).skills.includes(id)) return 'Actor does not know skill ' + id;
    if (skill.kind === 'ultimate' && kind === 'natural') return 'Ultimate requires an insert request';
    if (skill.kind === 'ultimate' ? this.read.flag(actor, 'noUltimate') : this.read.flag(actor, 'noSkill')) return 'Skill is restricted';
    return undefined;
  }

  error(actor: EntityId, id: string, targets: readonly EntityId[], kind: RequestKind, payment = true): string | undefined {
    const error = this.actorError(actor, id, kind);
    if (error) return error;
    const skill = this.skills.get(id)!;
    const mode = skill.target ?? 'none';
    const { min, max } = targetCount(skill);
    if (new Set(targets).size !== targets.length || targets.length < min || targets.length > max
      || !targets.every(target => this.targetEligible(actor, target, mode))) return 'Illegal skill targets';
    if (payment && !this.ledger.planPayment(actor, this.costs(skill, actor, targets))) return 'Skill is unaffordable';
    return undefined;
  }

  private *selections(actor: EntityId, skill: SkillDefinition, kind: RequestKind): Generator<ActionInput> {
    if (this.actorError(actor, skill.id, kind)) return;
    const mode = skill.target ?? 'none';
    const candidates = [...this.read.entities()].filter(entity => this.targetEligible(actor, entity.id, mode)).map(entity => entity.id);
    const { min, max } = targetCount(skill);
    // A target set lists its designated primary first. The remaining members
    // are canonicalized in instance order for discoverable choices.
    const picks = function* (values: readonly EntityId[], count: number, start = 0): Generator<readonly EntityId[]> {
      if (count === 0) { yield []; return; }
      for (let i = start; i <= values.length - count; i++) {
        for (const rest of picks(values, count - 1, i + 1)) yield [values[i]!, ...rest];
      }
    };
    if (min === 0 && this.ledger.planPayment(actor, this.costs(skill, actor, []))) yield { skill: skill.id, targets: [] };
    for (let count = Math.max(1, min); count <= Math.min(max, candidates.length); count++) {
      for (const primary of candidates) {
        for (const rest of picks(candidates.filter(id => id !== primary), count - 1)) {
          const targets = [primary, ...rest];
          if (this.ledger.planPayment(actor, this.costs(skill, actor, targets))) yield { skill: skill.id, targets };
        }
      }
    }
  }

  hasLegal(actor: EntityId, kind: RequestKind): boolean {
    if (!this.read.available(actor)) return false;
    return this.read.entity(actor).skills.some(id => !this.selections(actor, this.skills.get(id)!, kind).next().done);
  }

  legal(actor: EntityId, kind: RequestKind): readonly LegalAction[] {
    if (!this.read.available(actor)) return [];
    return this.read.entity(actor).skills.flatMap(id => {
      const skill = this.skills.get(id)!;
      const inputs = [...this.selections(actor, skill, kind)];
      if (inputs.length === 0) return [];
      const targets = [...new Set(inputs.flatMap(input => input.targets ?? []))];
      return [{ skill: id, kind: skill.kind, targetMode: skill.target ?? 'none', targets, inputs }];
    });
  }
}

function targetCount(skill: SkillDefinition): { readonly min: number; readonly max: number } {
  return skill.targetCount ?? (skill.target === undefined || skill.target === 'none' ? { min: 0, max: 0 } : { min: 1, max: 1 });
}

export function validateSkillDefinition(skill: SkillDefinition): void {
  if (!['basic', 'skill', 'ultimate'].includes(skill.kind) || !['none', 'ally', 'enemy', 'any'].includes(skill.target ?? 'none')) {
    throw new Error('Unsupported skill classification in ' + skill.id);
  }
  const { min, max } = targetCount(skill);
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || min > max ||
      ((skill.target ?? 'none') === 'none' && max !== 0)) throw new RangeError('Invalid target cardinality for ' + skill.id);
  for (const costs of [skill.costs, ...(skill.costOverrides ?? []).map(rule => rule.costs)]) {
    for (const alternative of costs ?? []) {
      for (const { payer } of alternative) {
        if (payer !== undefined && (!['actor', 'primary'].includes(payer) || (payer === 'primary' && min === 0))) {
          throw new Error('Invalid payer for ' + skill.id);
        }
      }
    }
  }
}
