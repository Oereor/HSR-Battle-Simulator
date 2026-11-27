import { AdapterError, expectNumber, expectObject, type SourceNode, type SourceRef } from './adapter.js';
import type { Expression } from './model.js';
import { member } from './parameter-source.js';
import { compilePostfixFragment, type PostfixBinding, type PostfixCompileOptions, type PostfixInstruction } from './postfix-fragment.js';

export interface CompiledNumericFragment {
  readonly expression: Expression;
  readonly value: SourceRef;
  readonly kind: 'fixed' | 'postfix';
  readonly instructions?: readonly PostfixInstruction[];
}

function exactFields(node: SourceNode, allowed: readonly string[]): void {
  for (const key of Object.keys(expectObject(node))) {
    if (!allowed.includes(key)) {
      throw new AdapterError({ code: 'unsupported-field', source: member(node, key).source,
        message: 'Unexpected scalar field ' + key });
    }
  }
}

export function compileNumericFragment(node: SourceNode, bindings: ReadonlyMap<number, PostfixBinding>,
  options?: PostfixCompileOptions): CompiledNumericFragment {
  const flag = member(node, 'IsDynamic');
  if (typeof flag.value !== 'boolean') {
    throw new AdapterError({ code: 'invalid-shape', source: flag.source, message: 'Expected a boolean IsDynamic flag' });
  }
  if (flag.value) {
    exactFields(node, ['IsDynamic', 'PostfixExpr']);
    const postfix = member(node, 'PostfixExpr');
    const compiled = compilePostfixFragment(postfix, bindings, options);
    return { expression: compiled.expression, kind: 'postfix', value: postfix.source, instructions: compiled.instructions };
  }
  exactFields(node, ['IsDynamic', 'FixedValue']);
  const fixed = member(node, 'FixedValue');
  exactFields(fixed, ['Value']);
  const value = member(fixed, 'Value');
  return { expression: { kind: 'literal', value: expectNumber(value) }, kind: 'fixed', value: value.source };
}
