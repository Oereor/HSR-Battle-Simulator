import {
  AdapterError, expectArray, SourceAdapter, type ConversionDomain, type ConversionResult, type NodeConversion, type SourceNode, type TypeConverter,
} from './adapter.js';
import type { Expression, Predicate, Target } from './model.js';
import { compileNumericFragment } from './numeric-fragment.js';
import type { PostfixCompileOptions } from './postfix-fragment.js';
import { targetFragmentDomain } from './target-fragment.js';
import { validPredicateFragment } from './target-validation.js';
import { bindProjectVariable, bindingName, variableKeyReference, type VariableFragmentBindings } from './variable-scope-binding.js';

export interface PredicateFragmentDomains { readonly target: Target; readonly predicate: Predicate }
export type PredicateFragmentBindings = VariableFragmentBindings;

const operators = new Map<string, Extract<Predicate, { kind: 'compare' }>['op']>([
  ['Equal', 'eq'], ['NotEqual', 'ne'], ['Less', 'lt'], ['LessEqual', 'lte'], ['Greater', 'gt'], ['GreaterEqual', 'gte'],
]);

function requirePredicate(result: NodeConversion<Predicate>, node: SourceNode): Predicate {
  if (result.status === 'converted') return result.value;
  throw new AdapterError({ code: 'invalid-output', source: node.source, message: 'Predicate cannot be ignored' });
}

function predicateList(kind: 'all' | 'any'): TypeConverter<PredicateFragmentDomains, Predicate> {
  return {
    fields: { required: ['PredicateList'] },
    method: { kind: 'inferred', reason: 'Evaluate ' + kind + ' child predicates in source order with project short-circuit semantics' },
    convert: ctx => {
      const list = ctx.field('PredicateList');
      const children = expectArray(list);
      if (children.length === 0) throw new AdapterError({ code: 'invalid-shape', source: list.source, message: 'Expected a nonempty predicate list' });
      return { kind, predicates: children.map(child => requirePredicate(ctx.convert('predicate', child), child)) };
    },
  };
}

export function predicateFragmentDomain(bindings: Omit<PredicateFragmentBindings, 'targetAliases'>): ConversionDomain<PredicateFragmentDomains, Predicate> {
  const policy: unknown = Object.getOwnPropertyDescriptor(bindings, 'policy')?.value;
  const entityVariables = Object.getOwnPropertyDescriptor(bindings, 'entityVariables')?.value === true;
  const parameters = bindings.parameters ?? new Map();
  const postfix: PostfixCompileOptions | undefined = Object.getOwnPropertyDescriptor(bindings, 'postfix')?.value;

  return {
    validate: validPredicateFragment,
    converters: {
      'RPG.GameCore.ByCompareDynamicValue': {
        fields: { required: ['DynamicKey', 'CompareType', 'CompareValue'], optional: ['ContextScope', 'TargetType'] },
        method: { kind: 'manual', reason: 'Apply an explicit project variable binding and numeric comparison' },
        convert: ctx => {
          const key = variableKeyReference(ctx.field('DynamicKey'));
          if (policy !== 'projectVariable') {
            throw new AdapterError({ code: 'unsupported-field', source: key.source, message: 'An explicit project variable policy is required' });
          }
          const comparison = ctx.field('CompareType');
          const op = operators.get(bindingName(comparison));
          if (!op) throw new AdapterError({ code: 'unsupported-field', source: comparison.source, message: 'Unknown comparison operator' });
          const { scope, name } = bindProjectVariable(key, bindings.variables, ctx.optional('ContextScope'), ctx.source, entityVariables);
          const rawTarget = ctx.optional('TargetType');
          let target: Target | undefined;
          if (rawTarget) {
            const converted = ctx.convert('target', rawTarget);
            if (converted.status === 'ignored') {
              throw new AdapterError({ code: 'invalid-output', source: rawTarget.source, message: 'Variable comparison target cannot be ignored' });
            }
            target = converted.value;
          }
          let left: Expression;
          if (scope === 'entity') {
            if (!target) throw new AdapterError({ code: 'invalid-shape', source: { ...ctx.source, pointer: ctx.source.pointer + '/TargetType' },
              message: 'Entity variable comparison requires an explicit TargetType' });
            left = { kind: 'entityVariable', target, name };
          } else {
            left = { kind: 'var', scope, name, ...(target && { scopeTarget: target }) };
          }
          const { expression: right } = compileNumericFragment(ctx.field('CompareValue'), parameters, postfix);
          return { kind: 'compare', op, left, right, valueType: 'number' };
        },
      },
      'RPG.GameCore.ByAnd': predicateList('all'),
      'RPG.GameCore.ByAny': predicateList('any'),
      'RPG.GameCore.ByNot': {
        fields: { required: ['Predicate'] },
        method: { kind: 'normalized', reason: 'Negate the child predicate' },
        convert: ctx => {
          const child = ctx.field('Predicate');
          return { kind: 'not', predicate: requirePredicate(ctx.convert('predicate', child), child) };
        },
      },
    },
  };
}

/** Convert bounded numeric variable predicates and their logical combinations. */
export function compilePredicateFragment(node: SourceNode, bindings: PredicateFragmentBindings = {}): ConversionResult<Predicate> {
  return new SourceAdapter<PredicateFragmentDomains>({
    target: targetFragmentDomain(bindings.targetAliases ?? {}),
    predicate: predicateFragmentDomain(bindings),
  }).convert('predicate', node);
}
