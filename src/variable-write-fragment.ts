import { AdapterError, SourceAdapter, type ConversionResult, type SourceNode, type TypeConverter } from './adapter.js';
import { scopeNames, type Target, type Task } from './model.js';
import { compileNumericFragment } from './numeric-fragment.js';
import type { PostfixCompileOptions } from './postfix-fragment.js';
import { targetFragmentDomain } from './target-fragment.js';
import { validExpression, validTarget } from './target-validation.js';
import { bindProjectVariable, variableKeyReference, type VariableFragmentBindings } from './variable-scope-binding.js';

export type VariableAssignment = Extract<Task, { type: 'declare' | 'set' | 'declareEntityVariable' | 'setEntityVariable' }>;
interface TargetDomain { readonly target: Target }
interface VariableDomains extends TargetDomain { readonly task: VariableAssignment }

export type VariableWriteBindings = VariableFragmentBindings;

export function validVariableWrite(value: unknown): value is VariableAssignment {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const fields = Object.getOwnPropertyDescriptors(value);
  const name: unknown = fields.name?.value;
  const type: unknown = fields.type?.value;
  if (typeof name !== 'string' || !name.trim() || fields.valueType?.value !== 'number' || !validExpression(fields.value?.value)) return false;
  if (type === 'declareEntityVariable' || type === 'setEntityVariable') return validTarget(fields.target?.value);
  return (type === 'declare' || type === 'set') && scopeNames.some(scope => scope === fields.scope?.value)
    && (!fields.scopeTarget || validTarget(fields.scopeTarget.value));
}

export function variableWriteConverters(
  bindings: Omit<VariableWriteBindings, 'targetAliases'>,
): Readonly<Record<string, TypeConverter<TargetDomain, VariableAssignment>>> {
  const parameters = bindings.parameters ?? new Map();
  const postfix: PostfixCompileOptions | undefined = Object.getOwnPropertyDescriptor(bindings, 'postfix')?.value;
  const policy: unknown = Object.getOwnPropertyDescriptor(bindings, 'policy')?.value;
  const entityVariables = Object.getOwnPropertyDescriptor(bindings, 'entityVariables')?.value === true;
  const rule = (type: 'declare' | 'set', field: 'ResetValue' | 'Value'): TypeConverter<TargetDomain, VariableAssignment> => ({
    fields: type === 'declare' ? { required: ['DynamicKey', field, 'TargetType'], optional: ['ContextScope'] }
      : { required: ['DynamicKey', field], optional: ['ContextScope', 'TargetType'] },
    method: { kind: 'manual', reason: 'Apply the explicit project variable scope, initializer and target binding' },
    convert: ctx => {
      const key = variableKeyReference(ctx.field('DynamicKey'));
      if (policy !== 'projectVariable') {
        throw new AdapterError({ code: 'unsupported-field', source: key.source, message: 'An explicit project variable policy is required' });
      }
      const { scope, name } = bindProjectVariable(key, bindings.variables, ctx.optional('ContextScope'), ctx.source, entityVariables);
      const target = type === 'declare' ? ctx.field('TargetType') : ctx.optional('TargetType');
      const converted = target && ctx.convert('target', target);
      if (converted?.status === 'ignored') {
        throw new AdapterError({ code: 'invalid-output', source: target!.source, message: 'Variable scope target cannot be ignored' });
      }
      const { expression } = compileNumericFragment(ctx.field(field), parameters, postfix);
      const metadata = { name, value: expression, valueType: 'number', sourceRef: ctx.source } as const;
      if (scope === 'entity') {
        if (!converted) throw new AdapterError({ code: 'invalid-shape',
          source: { ...ctx.source, pointer: ctx.source.pointer + '/TargetType' }, message: 'Entity variable write requires an explicit TargetType' });
        return { type: type === 'declare' ? 'declareEntityVariable' : 'setEntityVariable', target: converted.value, ...metadata };
      }
      return { type, scope, ...(converted && { scopeTarget: converted.value }), ...metadata };
    },
  });
  return { 'RPG.GameCore.DefineDynamicValue': rule('declare', 'ResetValue'), 'RPG.GameCore.SetDynamicValue': rule('set', 'Value') };
}

/** Convert explicit numeric declaration and update fragments into project variable writes. */
export function compileVariableWriteFragment(node: SourceNode, bindings: VariableWriteBindings = {}): ConversionResult<VariableAssignment> {
  return new SourceAdapter<VariableDomains>({
    target: targetFragmentDomain(bindings.targetAliases ?? {}),
    task: { validate: validVariableWrite, converters: variableWriteConverters(bindings) },
  }).convert('task', node);
}
