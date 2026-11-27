import { AdapterError, expectObject, expectString, type SourceNode, type SourceRef } from './adapter.js';
import { scopeNames, type Scope, type Target } from './model.js';
import { member } from './parameter-source.js';
import type { PostfixBinding, PostfixCompileOptions } from './postfix-fragment.js';

export interface VariableScopeBinding {
  readonly scope: Scope;
  readonly name: string;
  readonly sourceScope?: string;
}

export type ProjectVariableBinding = VariableScopeBinding | { readonly scope: 'entity'; readonly name: string };

export interface VariableFragmentBindings {
  readonly policy?: 'projectVariable';
  readonly entityVariables?: true;
  readonly variables?: ReadonlyMap<string, ProjectVariableBinding>;
  readonly targetAliases?: Readonly<Record<string, Target>>;
  readonly parameters?: ReadonlyMap<number, PostfixBinding>;
  readonly postfix?: PostfixCompileOptions;
}

export function variableKeyReference(node: SourceNode): SourceNode {
  if (typeof node.value === 'string') return node;
  for (const key of Object.keys(expectObject(node))) {
    if (key !== 'Value') {
      throw new AdapterError({ code: 'unsupported-field', source: member(node, key).source, message: 'Unknown variable key field' });
    }
  }
  return member(node, 'Value');
}

export function bindingName(node: SourceNode): string {
  const name = expectString(node);
  if (!name.trim()) throw new AdapterError({ code: 'invalid-shape', source: node.source, message: 'Expected a nonempty binding name' });
  return name;
}

export function bindVariableScope(reference: SourceNode, binding: unknown, sourceScope: SourceNode | undefined,
  node: SourceRef): { scope: Scope; name: string } {
  if (sourceScope?.value === 'TargetEntity') {
    throw new AdapterError({ code: 'unsupported-field', source: sourceScope.source, message: 'Entity-wide variable storage is unsupported' });
  }
  if (binding === undefined) {
    throw new AdapterError({ code: 'missing-parameter', source: reference.source, message: 'Variable has no explicit binding' });
  }
  const scopeName: unknown = binding && Object.getOwnPropertyDescriptor(binding, 'scope')?.value;
  const name: unknown = binding && Object.getOwnPropertyDescriptor(binding, 'name')?.value;
  const scopeBinding = binding && Object.getOwnPropertyDescriptor(binding, 'sourceScope');
  const scope = scopeNames.find(candidate => candidate === scopeName);
  if (!scope || typeof name !== 'string' || !name.trim() || (scopeBinding && (typeof scopeBinding.value !== 'string' || !scopeBinding.value.trim()))) {
    throw new AdapterError({ code: 'invalid-output', source: reference.source, message: 'Invalid variable binding' });
  }
  if (sourceScope && bindingName(sourceScope) !== scopeBinding?.value) {
    throw new AdapterError({ code: 'unsupported-field', source: sourceScope.source, message: 'Source context scope has no matching explicit binding' });
  }
  if (!sourceScope && scopeBinding) {
    throw new AdapterError({ code: 'invalid-shape', source: { ...node, pointer: node.pointer + '/ContextScope' },
      message: 'Expected the explicitly bound source context scope' });
  }
  return { scope, name };
}

export function bindProjectVariable(reference: SourceNode, bindings: ReadonlyMap<string, ProjectVariableBinding> | undefined,
  sourceScope: SourceNode | undefined, node: SourceRef, allowEntity: boolean): { scope: Scope | 'entity'; name: string } {
  const binding = bindings?.get(bindingName(reference));
  const requested: unknown = binding && Object.getOwnPropertyDescriptor(binding, 'scope')?.value;
  if (sourceScope?.value === 'TargetEntity' && allowEntity) {
    if (binding === undefined) {
      throw new AdapterError({ code: 'missing-parameter', source: reference.source, message: 'Variable has no explicit binding' });
    }
    const name: unknown = binding && Object.getOwnPropertyDescriptor(binding, 'name')?.value;
    if (requested !== 'entity' || typeof name !== 'string' || !name.trim()) {
      throw new AdapterError({ code: 'invalid-output', source: reference.source, message: 'Expected an explicit entity variable binding' });
    }
    return { scope: requested, name };
  }
  if (sourceScope?.value !== 'TargetEntity' && requested === 'entity') {
    throw new AdapterError({ code: 'unsupported-field', source: sourceScope?.source ?? {
      ...node, pointer: node.pointer + '/ContextScope',
    }, message: 'Entity variable binding requires the explicit TargetEntity source scope' });
  }
  return bindVariableScope(reference, binding, sourceScope, node);
}
