import { AdapterError, SourceAdapter, type ConversionResult, type SourceNode, type TypeConverter } from './adapter.js';
import { entityValueFields, scopeNames, statNames, type EntityValueField, type Stat, type Target, type Task } from './model.js';
import { targetFragmentDomain } from './target-fragment.js';
import { validExpression } from './target-validation.js';
import { bindingName, bindVariableScope, type VariableScopeBinding } from './variable-scope-binding.js';

export type PropertyAssignment = Extract<Task, { type: 'declare' | 'set' }>;
type PropertyProjection = Stat | EntityValueField;
interface TargetDomain { readonly target: Target }
interface PropertyDomains extends TargetDomain { readonly task: PropertyAssignment }

export interface PropertyReadBindings {
  readonly properties?: ReadonlyMap<string, PropertyProjection>;
  readonly variables?: ReadonlyMap<string, VariableScopeBinding & { readonly type: PropertyAssignment['type'] }>;
  readonly targetAliases?: Readonly<Record<string, Target>>;
}

export function validPropertyAssignment(value: unknown): value is PropertyAssignment {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const fields = Object.getOwnPropertyDescriptors(value);
  const type: unknown = fields.type?.value;
  const variable: unknown = fields.name?.value;
  const expression: unknown = fields.value?.value;
  return (type === 'declare' || type === 'set') && scopeNames.some(scope => scope === fields.scope?.value)
    && typeof variable === 'string' && !!variable.trim()
    && validExpression(expression) && (expression.kind === 'stat' || expression.kind === 'entityValue');
}

export function propertyTaskConverters(
  bindings: Omit<PropertyReadBindings, 'targetAliases'>,
): Readonly<Record<string, TypeConverter<TargetDomain, PropertyAssignment>>> {
  return {
    'RPG.GameCore.SetDynamicValueByProperty': {
      fields: { required: ['DynamicKey', 'ReadTargetType', 'Value'], optional: ['ContextScope'] },
      method: { kind: 'manual', reason: 'Bind the raw property and destination to explicit project values' },
      convert: ctx => {
        const property = ctx.field('Value');
        const label = bindingName(property);
        const projection = bindings.properties?.get(label);
        if (projection === undefined) {
          throw new AdapterError({ code: 'unsupported-field', source: property.source, message: 'Property has no explicit project projection' });
        }
        const stat = statNames.find(candidate => candidate === projection);
        const field = entityValueFields.find(candidate => candidate === projection);
        const read = stat !== undefined ? { kind: 'stat', stat } as const
          : field !== undefined ? { kind: 'entityValue', field } as const : undefined;
        if (!read) {
          throw new AdapterError({ code: 'invalid-output', source: property.source, message: 'Unknown project property projection' });
        }

        const destination = ctx.field('DynamicKey');
        const key = bindingName(destination);
        const binding = bindings.variables?.get(key);
        const variable = bindVariableScope(destination, binding, ctx.optional('ContextScope'), ctx.source);
        const type: unknown = binding && Object.getOwnPropertyDescriptor(binding, 'type')?.value;
        if (type !== 'declare' && type !== 'set') {
          throw new AdapterError({ code: 'invalid-output', source: destination.source, message: 'Invalid variable write binding' });
        }

        const targetField = ctx.field('ReadTargetType');
        const target = ctx.convert('target', targetField);
        if (target.status !== 'converted') {
          throw new AdapterError({ code: 'invalid-output', source: targetField.source, message: 'Property read target cannot be ignored' });
        }
        return { type, ...variable, value: { ...read, target: target.value }, sourceRef: ctx.source };
      },
    },
  };
}

/** Convert a property read using a single target and an explicit variable destination. */
export function compilePropertyReadFragment(node: SourceNode, bindings: PropertyReadBindings = {}): ConversionResult<PropertyAssignment> {
  return new SourceAdapter<PropertyDomains>({
    target: targetFragmentDomain(bindings.targetAliases ?? {}),
    task: { validate: validPropertyAssignment, converters: propertyTaskConverters(bindings) },
  }).convert('task', node);
}
