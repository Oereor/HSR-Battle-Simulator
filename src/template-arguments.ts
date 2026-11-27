import { AdapterError, expectObject, type SourceNode, type SourceRef } from './adapter.js';
import type { Expression } from './model.js';
import { compileNumericFragment } from './numeric-fragment.js';
import { member } from './parameter-source.js';
import type { PostfixBinding, PostfixCompileOptions, PostfixInstruction } from './postfix-fragment.js';

export interface TemplateArgumentRecord {
  readonly name: string;
  readonly parameter: string;
  readonly source: SourceRef;
  readonly value: SourceRef;
  readonly kind: 'fixed' | 'postfix';
  readonly instructions?: readonly PostfixInstruction[];
}

export interface CompiledTemplateArguments {
  readonly parameters: readonly string[];
  readonly args: Readonly<Record<string, Expression>>;
  readonly records: readonly TemplateArgumentRecord[];
}

/** Compile a DynamicValues dictionary against explicit raw-name to project-formal bindings. */
export function compileTemplateArguments(node: SourceNode, formals: ReadonlyMap<string, string>,
  callerBindings: ReadonlyMap<number, PostfixBinding> = new Map(), options?: PostfixCompileOptions): CompiledTemplateArguments {
  const fields = expectObject(node);
  for (const key of Object.keys(fields)) {
    if (!formals.has(key)) {
      throw new AdapterError({ code: 'unsupported-field', source: member(node, key).source,
        message: 'Template argument has no explicit formal binding' });
    }
  }

  const parameters = new Set<string>();
  const args: [string, Expression][] = [];
  const records: TemplateArgumentRecord[] = [];
  for (const [name, parameter] of formals) {
    if (typeof name !== 'string') {
      throw new AdapterError({ code: 'invalid-output', source: node.source, message: 'Template formal binding must name a source field' });
    }
    const argument = member(node, name);
    if (!name.trim() || typeof parameter !== 'string' || !parameter.trim()) {
      throw new AdapterError({ code: 'invalid-output', source: argument.source, message: 'Template formal binding must name a project parameter' });
    }
    if (parameters.has(parameter)) {
      throw new AdapterError({ code: 'duplicate-symbol', source: argument.source, message: 'Template formal binding repeats a project parameter' });
    }
    parameters.add(parameter);

    const { expression, ...provenance } = compileNumericFragment(argument, callerBindings, options);
    args.push([parameter, expression]);
    records.push({ name, parameter, source: argument.source, ...provenance });
  }
  return { parameters: [...parameters], args: Object.fromEntries(args), records };
}
