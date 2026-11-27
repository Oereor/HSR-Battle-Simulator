import {
  AdapterError, expectArray, expectNumber, expectObject, expectString, type AdapterCode, type SourceNode, type SourceRef,
} from './adapter.js';
import { scopeNames, type Expression, type Scope, type Target } from './model.js';
import { targetSyntaxSize, validExpression } from './target-validation.js';

export type PostfixBinding = string | { readonly name: string; readonly scope: Scope }
  | { readonly name: string; readonly scope: 'entity'; readonly target: Target };

export interface PostfixCompileOptions {
  readonly division?: 'candidate';
  readonly negation?: 'candidate';
}

export interface PostfixInstruction {
  readonly byteOffset: number;
  readonly operation: 'fixed' | 'parameter' | 'add' | 'subtract' | 'multiply' | 'divide' | 'negate' | 'result';
  readonly source: SourceRef;
}

export interface CompiledPostfixFragment {
  readonly expression: Expression;
  readonly source: SourceRef;
  readonly instructions: readonly PostfixInstruction[];
}

const maxBytes = 4_096;
const maxDepth = 96;
const maxOperands = 256;
const maxBoundTargetNodes = 40_000;

interface BoundLoad {
  readonly expression: Extract<Expression, { kind: 'var' | 'entityVariable' }>;
  readonly targetNodes: number;
}

function field(node: SourceNode, name: string): SourceNode {
  const fields = expectObject(node);
  const source = { ...node.source, pointer: node.source.pointer + '/' + name.replaceAll('~', '~0').replaceAll('/', '~1') };
  const value = Object.hasOwn(fields, name) ? fields[name] : undefined;
  if (value === undefined) throw new AdapterError({ code: 'invalid-shape', source, message: 'Missing field ' + name });
  return { source, value };
}

function exactFields(node: SourceNode, fields: readonly string[]): void {
  for (const key of Object.keys(expectObject(node))) {
    if (!fields.includes(key)) {
      throw new AdapterError({ code: 'unsupported-field', source: field(node, key).source, message: 'Unexpected field ' + key });
    }
  }
}

function fail(code: AdapterCode, source: SourceRef, message: string, byteOffset?: number): never {
  throw new AdapterError({ code, source, message, ...(byteOffset === undefined ? {} : { byteOffset }) });
}

function operandTable(node: SourceNode): readonly SourceNode[] {
  if (Array.isArray(node.value) && node.value.length > maxOperands) {
    fail('source-limit', node.source, 'Operand table exceeds the one-byte index range of this subset');
  }
  return expectArray(node);
}

function loadBinding(binding: PostfixBinding | undefined, remainingTargetNodes: number): BoundLoad | 'source-limit' | null {
  if (typeof binding === 'string') {
    return binding.trim() ? { expression: { kind: 'var', scope: 'parameter', name: binding }, targetNodes: 0 } : null;
  }
  if (!binding || typeof binding !== 'object') return null;
  try {
    const name: unknown = Object.getOwnPropertyDescriptor(binding, 'name')?.value;
    const requested: unknown = Object.getOwnPropertyDescriptor(binding, 'scope')?.value;
    if (typeof name !== 'string' || !name.trim()) return null;
    if (requested === 'entity') {
      const target = Object.getOwnPropertyDescriptor(binding, 'target')?.value as Target | undefined;
      const targetNodes = targetSyntaxSize(target);
      if (target === undefined || targetNodes === undefined) return null;
      if (targetNodes > remainingTargetNodes) return 'source-limit';
      return { expression: { kind: 'entityVariable', target: structuredClone(target), name }, targetNodes };
    }
    const scope = scopeNames.find(candidate => candidate === requested);
    return scope === undefined ? null : { expression: { kind: 'var', scope, name }, targetNodes: 0 };
  } catch {
    return null;
  }
}

/** Compiles the documented candidate subset using explicitly named project parameters. */
export function compilePostfixFragment(
  node: SourceNode, bindings: ReadonlyMap<number, PostfixBinding>, options: PostfixCompileOptions = {},
): CompiledPostfixFragment {
  exactFields(node, ['OpCodes', 'FixedValues', 'DynamicHashes']);
  const divisionEnabled = Object.getOwnPropertyDescriptor(options, 'division')?.value === 'candidate';
  const negationEnabled = Object.getOwnPropertyDescriptor(options, 'negation')?.value === 'candidate';
  const encoded = field(node, 'OpCodes');
  const text = expectString(encoded);
  if (text.length > 4 * Math.ceil(maxBytes / 3)) fail('source-limit', encoded.source, 'Postfix bytecode exceeds bounded subset limit');
  const bytes = Buffer.from(text, 'base64');
  if (bytes.length === 0 || bytes.toString('base64') !== text) {
    fail('invalid-shape', encoded.source, 'Expected nonempty canonical Base64');
  }
  if (bytes.length > maxBytes) fail('source-limit', encoded.source, 'Postfix bytecode exceeds bounded subset limit');

  const fixed = operandTable(field(node, 'FixedValues')).map(item => {
    exactFields(item, ['Value']);
    const operand = field(item, 'Value');
    return { value: expectNumber(operand), source: operand.source };
  });
  const dynamic = operandTable(field(node, 'DynamicHashes')).map(item => {
    const value = expectNumber(item);
    if (!Number.isSafeInteger(value)) fail('invalid-shape', item.source, 'Dynamic hash must be a safe integer identity');
    return { value, source: item.source };
  });
  const stack: { readonly expression: Expression | null; readonly depth: number }[] = [];
  const instructions: PostfixInstruction[] = [];
  const boundLoads = new Map<number, BoundLoad>();
  let remainingTargetNodes = maxBoundTargetNodes;
  let unresolved: { readonly source: SourceRef; readonly byteOffset: number; readonly code: 'missing-parameter' | 'invalid-output' | 'source-limit' } | undefined;

  for (let i = 0; i < bytes.length; i++) {
    const opcode = bytes[i]!;
    const byteOffset = i;
    if (opcode === 0x11) {
      if (i !== bytes.length - 1 || stack.length !== 1) {
        fail('invalid-shape', encoded.source, 'Result marker must end the program with exactly one stack value', byteOffset);
      }
      if (unresolved) {
        const messages = {
          'missing-parameter': 'Dynamic hash requires an explicit runtime parameter binding',
          'invalid-output': 'Dynamic hash binding has an invalid name, scope or target',
          'source-limit': 'Dynamic hash bindings exceed the expanded target limit',
        };
        fail(unresolved.code, unresolved.source, messages[unresolved.code], unresolved.byteOffset);
      }
      const expression = stack[0]!.expression;
      if (expression === null) fail('invalid-output', encoded.source, 'Postfix result has an unresolved expression', byteOffset);
      if (remainingTargetNodes < maxBoundTargetNodes && !validExpression(expression)) {
        fail('source-limit', encoded.source, 'Postfix result exceeds composed expression limits', byteOffset);
      }
      instructions.push({ byteOffset, operation: 'result', source: encoded.source });
      return { source: node.source, expression, instructions };
    }

    if (opcode === 0x00 || opcode === 0x01) {
      const index = bytes[++i];
      if (index === undefined) fail('invalid-shape', encoded.source, 'Truncated load operand', byteOffset);
      const operand = (opcode === 0x00 ? fixed : dynamic)[index];
      if (!operand) fail('invalid-shape', encoded.source, 'Postfix operand index is out of range', byteOffset);
      if (opcode === 0x00) {
        stack.push({ expression: { kind: 'literal', value: operand.value }, depth: 1 });
        instructions.push({ byteOffset, operation: 'fixed', source: operand.source });
      } else {
        let load: BoundLoad | null = null;
        if (unresolved === undefined) {
          const binding = bindings.get(operand.value);
          const candidate = boundLoads.get(operand.value) ?? loadBinding(binding, remainingTargetNodes);
          if (candidate === 'source-limit' || (candidate !== null && candidate.targetNodes > remainingTargetNodes)) {
            unresolved = { source: operand.source, byteOffset, code: 'source-limit' };
          } else if (candidate === null) {
            const code = binding === undefined || typeof binding === 'string' ? 'missing-parameter' : 'invalid-output';
            unresolved = { source: operand.source, byteOffset, code };
          } else {
            load = candidate;
            boundLoads.set(operand.value, load);
            // Each load contributes to the expanded expression even when the binding is shared.
            remainingTargetNodes -= load.targetNodes;
          }
        }
        // An unbound load still occupies a stack slot so opcode and arity errors retain priority.
        stack.push({ expression: load?.expression ?? null, depth: 1 });
        instructions.push({ byteOffset, operation: 'parameter', source: operand.source });
      }
      continue;
    }

    if (opcode === 0x0e && negationEnabled) {
      const operand = stack.pop();
      if (!operand) fail('invalid-shape', encoded.source, 'Postfix stack underflow', byteOffset);
      const depth = operand.depth + 1;
      if (depth > maxDepth) fail('source-limit', encoded.source, 'Postfix expression exceeds AST depth limit', byteOffset);
      stack.push({ expression: operand.expression && { kind: 'negate', value: operand.expression }, depth });
      instructions.push({ byteOffset, operation: 'negate', source: encoded.source });
      continue;
    }

    const arithmetic = opcode === 0x02 ? ['+', 'add'] as const
      : opcode === 0x03 ? ['-', 'subtract'] as const
      : opcode === 0x04 ? ['*', 'multiply'] as const
      : opcode === 0x05 && divisionEnabled ? ['/', 'divide'] as const : undefined;
    if (!arithmetic) {
      fail('unsupported-opcode', encoded.source, 'Opcode outside the candidate subset: 0x' + opcode.toString(16).padStart(2, '0'), byteOffset);
    }
    const right = stack.pop();
    const left = stack.pop();
    if (!left || !right) fail('invalid-shape', encoded.source, 'Postfix stack underflow', byteOffset);
    const depth = Math.max(left.depth, right.depth) + 1;
    if (depth > maxDepth) fail('source-limit', encoded.source, 'Postfix expression exceeds AST depth limit', byteOffset);
    const [op, operation] = arithmetic;
    const expression = left.expression && right.expression
      ? { kind: 'binary', op, left: left.expression, right: right.expression } as const : null;
    stack.push({ expression, depth });
    instructions.push({ byteOffset, operation, source: encoded.source });
  }

  return fail('invalid-shape', encoded.source, 'Missing Postfix result marker', bytes.length);
}
