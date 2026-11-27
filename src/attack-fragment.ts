import {
  AdapterError, expectObject, expectString, SourceAdapter, type ConversionDomain, type ConversionResult, type SourceNode, type TypeConverter,
} from './adapter.js';
import type { HitDefinition, Target, Task } from './model.js';
import { compileNumericFragment } from './numeric-fragment.js';
import { member } from './parameter-source.js';
import type { PostfixBinding, PostfixCompileOptions } from './postfix-fragment.js';
import { targetFragmentDomain } from './target-fragment.js';
import { validExpression, validTarget } from './target-validation.js';

type FragmentAttack = Extract<Task, { type: 'attack' }>;

interface AttackData {
  readonly element: string;
  readonly category?: string;
  readonly hit: HitDefinition;
}

export interface AttackFragmentDomains { readonly target: Target; readonly attackData: AttackData }

export interface AttackFragmentBindings {
  readonly policy?: 'projectAttack';
  readonly stance?: 'projectToughness';
  readonly targetAliases?: Readonly<Record<string, Target>>;
  readonly elements?: ReadonlyMap<string, string>;
  readonly categories?: ReadonlyMap<string, string>;
  readonly parameters?: ReadonlyMap<number, PostfixBinding>;
  readonly postfix?: PostfixCompileOptions;
}

function mappedName(node: SourceNode, bindings: ReadonlyMap<string, string> | undefined, label: string): string {
  const name = expectString(node);
  if (!name.trim()) throw new AdapterError({ code: 'invalid-shape', source: node.source, message: 'Empty ' + label });
  const mapped = bindings?.get(name);
  if (mapped === undefined) {
    throw new AdapterError({ code: 'unsupported-field', source: node.source, message: 'No explicit ' + label + ' binding' });
  }
  if (typeof mapped !== 'string' || !mapped.trim()) {
    throw new AdapterError({ code: 'invalid-output', source: node.source, message: 'Invalid bound ' + label });
  }
  return mapped;
}

function validAttackData(data: unknown): data is AttackData {
  if (!data || typeof data !== 'object') return false;
  const fields = Object.getOwnPropertyDescriptors(data);
  const hit: unknown = fields.hit?.value;
  if (typeof fields.element?.value !== 'string' || (fields.category && typeof fields.category.value !== 'string')
    || !hit || typeof hit !== 'object') return false;
  const scalars = Object.getOwnPropertyDescriptors(hit);
  return validExpression(scalars.power?.value) && (!scalars.toughness || validExpression(scalars.toughness.value));
}

export function validAttackFragment(value: unknown): value is FragmentAttack {
  if (!value || typeof value !== 'object') return false;
  const fields = Object.getOwnPropertyDescriptors(value);
  const hits: unknown = fields.hits?.value;
  if (fields.type?.value !== 'attack' || !Array.isArray(hits) || hits.length !== 1 || !validTarget(fields.target?.value)
    || (fields.attacker && !validTarget(fields.attacker.value))) return false;
  return validAttackData({ element: fields.element?.value, ...(fields.category && { category: fields.category.value }),
    hit: Object.getOwnPropertyDescriptor(hits, '0')?.value });
}

function attackScalar(node: SourceNode, parameters: ReadonlyMap<number, PostfixBinding>, options?: PostfixCompileOptions) {
  const { expression, value, instructions } = compileNumericFragment(node, parameters, options);
  const negativeLiteral = expression.kind === 'literal' && typeof expression.value === 'number' && expression.value < 0;
  const negatedPositive = expression.kind === 'negate' && expression.value.kind === 'literal'
    && typeof expression.value.value === 'number' && expression.value.value > 0;
  if (negativeLiteral || negatedPositive) {
    const step = instructions?.find(instruction => instruction.operation === (negatedPositive ? 'negate' : 'fixed'));
    throw new AdapterError({ code: 'invalid-shape', source: step?.source ?? value,
      ...(step && { byteOffset: step.byteOffset }), message: 'Project attack scalars must be nonnegative' });
  }
  return expression;
}

export function attackDataDomain(bindings: Omit<AttackFragmentBindings, 'targetAliases'>): ConversionDomain<AttackFragmentDomains, AttackData> {
  const parameters = bindings.parameters ?? new Map();
  const postfix: PostfixCompileOptions | undefined = Object.getOwnPropertyDescriptor(bindings, 'postfix')?.value;
  return {
    validate: validAttackData,
    converters: {
      'RPG.GameCore.AttackData': {
        fields: { required: ['DamageType', 'DamagePercentage'], optional: ['AttackType', 'StanceValue'] },
        method: { kind: 'manual', reason: 'Use the explicit project attack policy and scalar bindings' },
        convert: ctx => {
          if (bindings.policy !== 'projectAttack') {
            throw new AdapterError({ code: 'unsupported-field', source: ctx.source, message: 'An explicit project attack policy is required' });
          }
          const damageType = ctx.field('DamageType');
          for (const key of Object.keys(expectObject(damageType))) {
            if (key !== 'DamageType') {
              throw new AdapterError({ code: 'unsupported-field', source: member(damageType, key).source, message: 'Unknown damage type field' });
            }
          }
          const element = mappedName(member(damageType, 'DamageType'), bindings.elements, 'element');
          const attackType = ctx.optional('AttackType');
          const category = attackType && mappedName(attackType, bindings.categories, 'attack category');
          const stance = ctx.optional('StanceValue');
          if (stance && bindings.stance !== 'projectToughness') {
            throw new AdapterError({ code: 'unsupported-field', source: stance.source, message: 'An explicit project toughness policy is required' });
          }
          const power = attackScalar(ctx.field('DamagePercentage'), parameters, postfix);
          const toughness = stance && attackScalar(stance, parameters, postfix);
          return { element, ...(category !== undefined && { category }), hit: { power, ...(toughness && { toughness }) } };
        },
      },
    },
  };
}

export const attackTaskConverters: Readonly<Record<string, TypeConverter<AttackFragmentDomains, FragmentAttack>>> = {
  'RPG.GameCore.DamageByAttackProperty': {
    fields: { required: ['TargetType', 'AttackProperty'], optional: ['OverrideAttacker'] },
    method: { kind: 'inferred', reason: 'Project attack and hit frames settle the explicitly bound fragment' },
    convert: ctx => {
      const property = ctx.field('AttackProperty');
      const target = ctx.field('TargetType');
      const override = ctx.optional('OverrideAttacker');
      const data = ctx.convert('attackData', property);
      const targets = ctx.convert('target', target);
      const attacker = override && ctx.convert('target', override);
      if (data.status !== 'converted' || targets.status !== 'converted' || attacker?.status === 'ignored') {
        throw new AdapterError({ code: 'invalid-output', source: ctx.source, message: 'Attack inputs cannot be ignored' });
      }
      const { hit, ...labels } = data.value;
      return { type: 'attack', target: targets.value, ...(attacker && { attacker: attacker.value }),
        hits: [hit], sourceRef: ctx.source, ...labels };
    },
  },
};

/** Convert a supported damage task using an explicit project attack policy. */
export function compileAttackFragment(node: SourceNode, bindings: AttackFragmentBindings = {}): ConversionResult<FragmentAttack> {
  return new SourceAdapter<AttackFragmentDomains & { readonly task: FragmentAttack }>({
    attackData: attackDataDomain(bindings), target: targetFragmentDomain(bindings.targetAliases ?? {}),
    task: { validate: validAttackFragment, converters: attackTaskConverters },
  }).convert('task', node);
}
