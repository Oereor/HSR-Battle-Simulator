import {
  AdapterError, expectObject, expectString, SourceAdapter, type ConversionResult, type SourceNode, type TypeConverter,
} from './adapter.js';
import type { Target, Task } from './model.js';
import { targetFragmentDomain } from './target-fragment.js';
import { validTarget } from './target-validation.js';

export type ModifierTask = Extract<Task, { type: 'addModifier' | 'removeSelfModifier' }>;
interface ModifierTaskDomains { readonly task: ModifierTask; readonly target: Target }

export interface ModifierTaskBindings {
  readonly targetAliases?: Readonly<Record<string, Target>>;
  readonly modifiers?: Readonly<Record<string, string>>;
}

function literalName(node: SourceNode): SourceNode {
  const object = expectObject(node);
  for (const key of Object.keys(object)) {
    if (key !== 'Value') {
      const pointer = node.source.pointer + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1');
      throw new AdapterError({ code: 'unsupported-field', source: { ...node.source, pointer },
        message: 'Expected a literal modifier reference' });
    }
  }
  const source = { ...node.source, pointer: node.source.pointer + '/Value' };
  if (!Object.hasOwn(object, 'Value')) {
    throw new AdapterError({ code: 'invalid-shape', source, message: 'Missing literal modifier name' });
  }
  return { source, value: object.Value! };
}

export function validModifierTask(value: unknown): value is ModifierTask {
  if (!value || typeof value !== 'object' || !('type' in value)) return false;
  return value.type === 'removeSelfModifier' || (value.type === 'addModifier'
    && 'modifier' in value && typeof value.modifier === 'string' && value.modifier.trim() !== ''
    && 'target' in value && validTarget(value.target));
}

export function modifierTaskConverters(
  modifiers: Readonly<Record<string, string>>,
): Readonly<Record<string, TypeConverter<{ readonly target: Target }, ModifierTask>>> {
  return {
    'RPG.GameCore.AddModifier': {
      fields: { required: ['ModifierName', 'TargetType'] },
      method: { kind: 'manual', reason: 'Resolve the literal modifier and target against project bindings' },
      convert: ctx => {
        const ref = literalName(ctx.field('ModifierName'));
        const name = expectString(ref);
        if (!name.trim()) {
          throw new AdapterError({ code: 'invalid-shape', source: ref.source, message: 'Empty modifier name' });
        }
        const entry = Object.getOwnPropertyDescriptor(modifiers, name);
        if (entry && !Object.hasOwn(entry, 'value')) {
          throw new AdapterError({ code: 'invalid-output', source: ref.source, message: 'Modifier binding must be a data property' });
        }
        const modifier: unknown = entry?.value;
        if (modifier === undefined) {
          throw new AdapterError({ code: 'missing-symbol', source: ref.source, message: 'Modifier has no explicit binding' });
        }
        if (typeof modifier !== 'string' || !modifier.trim()) {
          throw new AdapterError({ code: 'invalid-output', source: ref.source, message: 'Modifier binding must be a nonempty project ID' });
        }
        const targetNode = ctx.field('TargetType');
        const target = ctx.convert('target', targetNode);
        if (target.status !== 'converted') {
          throw new AdapterError({ code: 'invalid-output', source: targetNode.source, message: 'Modifier target cannot be ignored' });
        }
        return { type: 'addModifier', target: target.value, modifier, sourceRef: ctx.source };
      },
    },
    'RPG.GameCore.RemoveSelfModifier': {
      fields: {},
      method: { kind: 'inferred', reason: 'Apply project removal to the active modifier instance' },
      convert: ctx => ({ type: 'removeSelfModifier', sourceRef: ctx.source }),
    },
  };
}

/** Convert isolated membership tasks with explicit project bindings. */
export function compileModifierTaskFragment(node: SourceNode, bindings: ModifierTaskBindings = {}): ConversionResult<ModifierTask> {
  const adapter = new SourceAdapter<ModifierTaskDomains>({
    task: { validate: validModifierTask, converters: modifierTaskConverters(bindings.modifiers ?? {}) },
    target: targetFragmentDomain(bindings.targetAliases ?? {}),
  });
  return adapter.convert('task', node);
}
