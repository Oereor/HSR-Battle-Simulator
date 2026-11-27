import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

export type Json = null | boolean | number | string | SourceNumber | readonly Json[] | JsonObject;

const numericLexeme = '-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[Ee][+-]?[0-9]+)?';
const completeNumber = new RegExp('^' + numericLexeme + '$');

/** A source numeric lexeme whose value cannot round-trip through Number. */
export class SourceNumber {
  private constructor(readonly lexeme: string) {}

  static retained(lexeme: string): SourceNumber {
    if (completeNumber.exec(lexeme)?.[0] !== lexeme) throw new TypeError('Invalid JSON numeric lexeme');
    return Object.freeze(new SourceNumber(lexeme));
  }
}
export interface JsonObject { readonly [name: string]: Json }

export interface SourceRef {
  readonly file: string;
  readonly revision: string;
  readonly pointer: string;
}

export interface SourceNode {
  readonly source: SourceRef;
  readonly value: Json;
}

export type AdapterCode =
  | 'source-path' | 'source-read' | 'invalid-json' | 'source-limit' | 'duplicate-key' | 'invalid-pointer'
  | 'invalid-shape' | 'duplicate-symbol' | 'ambiguous-symbol' | 'missing-symbol' | 'reference-cycle' | 'missing-parameter' | 'ambiguous-parameter'
  | 'unsupported-type' | 'unsupported-field' | 'unsupported-opcode' | 'invalid-output' | 'converter-error';

export interface AdapterDiagnostic {
  readonly code: AdapterCode;
  readonly source: SourceRef;
  readonly message: string;
  readonly offset?: number;
  readonly byteOffset?: number;
  readonly related?: readonly SourceRef[];
}

export class AdapterError extends Error {
  readonly diagnostic: AdapterDiagnostic;

  constructor(diagnostic: AdapterDiagnostic, options?: ErrorOptions) {
    const { source, message } = diagnostic;
    super(source.revision + ':' + source.file + '#' + source.pointer + ' ' + message, options);
    this.name = 'AdapterError';
    this.diagnostic = Object.freeze({
      ...diagnostic, source: Object.freeze({ ...source }),
      ...(diagnostic.related ? { related: Object.freeze(diagnostic.related.map(ref => Object.freeze({ ...ref }))) } : {}),
    });
  }
}

function fail(code: AdapterCode, source: SourceRef, message: string): never {
  throw new AdapterError({ code, source, message });
}

function append(pointer: string, token: string): string {
  return pointer + '/' + token.replaceAll('~', '~0').replaceAll('/', '~1');
}

function atKey(source: SourceRef, key: string): SourceRef {
  return Object.freeze({ ...source, pointer: append(source.pointer, key) });
}

function nodeAt(node: SourceNode, key: string, value: Json): SourceNode {
  return Object.freeze({ source: atKey(node.source, key), value });
}

export function expectObject(node: SourceNode): JsonObject {
  if (node.value === null || typeof node.value !== 'object' || Array.isArray(node.value) || node.value instanceof SourceNumber) {
    fail('invalid-shape', node.source, 'Expected a JSON object');
  }
  return node.value as JsonObject;
}

export function expectString(node: SourceNode): string {
  if (typeof node.value !== 'string') fail('invalid-shape', node.source, 'Expected a string');
  return node.value;
}

export function expectNumberText(node: SourceNode): string {
  if (node.value instanceof SourceNumber) return node.value.lexeme;
  return expectNumber(node).toString();
}

export function expectNumber(node: SourceNode): number {
  if (node.value instanceof SourceNumber) {
    fail('invalid-shape', node.source, 'Source number requires an explicit lossless conversion');
  }
  if (typeof node.value !== 'number' || !Number.isFinite(node.value)) fail('invalid-shape', node.source, 'Expected a finite number');
  return node.value;
}

export function expectArray(node: SourceNode): readonly SourceNode[] {
  if (!Array.isArray(node.value)) fail('invalid-shape', node.source, 'Expected a JSON array');
  return node.value.map((value: Json, index) => nodeAt(node, String(index), value));
}

export interface SourceLimits {
  readonly maxBytes?: number;
  readonly maxDepth?: number;
  readonly maxNodes?: number;
  readonly numberMode?: 'reject-lossy' | 'retain-lexemes';
}

function limit(value: number, label: string, max: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    throw new RangeError(label + ' must be a positive integer no greater than ' + max);
  }
  return value;
}

function bounds(options: SourceLimits): Required<SourceLimits> {
  const numberMode = options.numberMode ?? 'reject-lossy';
  if (numberMode !== 'reject-lossy' && numberMode !== 'retain-lexemes') throw new TypeError('Unsupported source numeric mode');
  return {
    numberMode,
    maxBytes: limit(options.maxBytes ?? 4 * 1024 * 1024, 'maxBytes', 128 * 1024 * 1024),
    maxDepth: limit(options.maxDepth ?? 96, 'maxDepth', 256),
    maxNodes: limit(options.maxNodes ?? 200_000, 'maxNodes', 2_000_000),
  };
}

function sourceRef(file: string, revision: string): SourceRef {
  const source = Object.freeze({ file, revision, pointer: '' });
  if (!file || isAbsolute(file) || /[\\\0:]/.test(file)
    || file.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
    fail('source-path', source, 'Expected a canonical path relative to the source root');
  }
  if (!revision || /\s/.test(revision)) fail('source-path', source, 'Expected a nonempty source revision');
  return source;
}

/** A bounded parser with duplicate member detection before object materialization. */
function canonicalDecimal(text: string): string {
  const [mantissa = '', exponent = '0'] = text.toLowerCase().split('e');
  const negative = mantissa.startsWith('-');
  const [whole = '', fraction = ''] = (negative ? mantissa.slice(1) : mantissa).split('.');
  const digits = (whole + fraction).replace(/^0+/, '');
  if (digits === '') return '0';
  const significant = digits.replace(/0+$/, '');
  const scale = Number(exponent) - fraction.length + digits.length - significant.length;
  return (negative ? '-' : '') + significant + 'e' + scale;
}

class StrictParser {
  private offset = 0;
  private nodes = 0;
  private readonly number = new RegExp(numericLexeme, 'y');

  constructor(
    private readonly text: string,
    private readonly source: SourceRef,
    private readonly limits: Required<SourceLimits>,
  ) {}

  parse(): Json {
    const result = this.value('', 0);
    this.space();
    if (this.offset !== this.text.length) this.error('invalid-json', '', 'Unexpected input after JSON value');
    return result;
  }

  private error(code: AdapterCode, pointer: string, message: string): never {
    throw new AdapterError({ code, source: { ...this.source, pointer }, message, offset: Math.min(this.offset, this.text.length) });
  }

  private space(): void {
    while (this.offset < this.text.length && ' \n\r\t'.includes(this.text[this.offset]!)) this.offset++;
  }

  private value(pointer: string, depth: number): Json {
    if (depth > this.limits.maxDepth) this.error('source-limit', pointer, 'JSON nesting exceeds maxDepth');
    if (++this.nodes > this.limits.maxNodes) this.error('source-limit', pointer, 'JSON values exceed maxNodes');
    this.space();
    switch (this.text[this.offset]) {
      case '{': return this.object(pointer, depth);
      case '[': return this.array(pointer, depth);
      case '"': return this.string(pointer);
      case 't':
        if (this.text.startsWith('true', this.offset)) { this.offset += 4; return true; }
        break;
      case 'f':
        if (this.text.startsWith('false', this.offset)) { this.offset += 5; return false; }
        break;
      case 'n':
        if (this.text.startsWith('null', this.offset)) { this.offset += 4; return null; }
        break;
      default: {
        this.number.lastIndex = this.offset;
        const match = this.number.exec(this.text);
        if (match) {
          this.offset = this.number.lastIndex;
          const lexeme = match[0];
          const value = Number(lexeme);
          if (Number.isFinite(value) && canonicalDecimal(lexeme) === canonicalDecimal(value.toString())) return value;
          if (this.limits.numberMode === 'retain-lexemes') return SourceNumber.retained(lexeme);
          if (!Number.isFinite(value)) this.error('invalid-json', pointer, 'JSON number is outside the finite range');
          this.error('invalid-json', pointer, 'JSON number is not exactly representable as a decimal Number');
        }
      }
    }
    this.error('invalid-json', pointer, 'Expected a JSON value');
  }

  private string(pointer: string): string {
    const start = this.offset++;
    while (this.offset < this.text.length) {
      const token = this.text[this.offset++];
      if (token === '\\') {
        this.offset++;
      } else if (token === '"') {
        try {
          return JSON.parse(this.text.slice(start, this.offset)) as string;
        } catch {
          this.error('invalid-json', pointer, 'Invalid JSON string');
        }
      }
    }
    this.error('invalid-json', pointer, 'Unterminated JSON string');
  }

  private object(pointer: string, depth: number): JsonObject {
    const result: Record<string, Json> = Object.create(null) as Record<string, Json>;
    this.offset++;
    this.space();
    if (this.text[this.offset] === '}') { this.offset++; return Object.freeze(result); }
    for (;;) {
      this.space();
      if (this.text[this.offset] !== '"') this.error('invalid-json', pointer, 'Expected a JSON member name');
      const key = this.string(pointer);
      const member = append(pointer, key);
      if (Object.hasOwn(result, key)) this.error('duplicate-key', member, 'Duplicate JSON member');
      this.space();
      if (this.text[this.offset++] !== ':') this.error('invalid-json', member, 'Expected a colon after member name');
      result[key] = this.value(member, depth + 1);
      this.space();
      const next = this.text[this.offset++];
      if (next === '}') return Object.freeze(result);
      if (next !== ',') this.error('invalid-json', pointer, 'Expected a comma or closing brace');
    }
  }

  private array(pointer: string, depth: number): readonly Json[] {
    const result: Json[] = [];
    this.offset++;
    this.space();
    if (this.text[this.offset] === ']') { this.offset++; return Object.freeze(result); }
    for (;;) {
      result.push(this.value(append(pointer, String(result.length)), depth + 1));
      this.space();
      const next = this.text[this.offset++];
      if (next === ']') return Object.freeze(result);
      if (next !== ',') this.error('invalid-json', pointer, 'Expected a comma or closing bracket');
    }
  }
}

export class SourceDocument {
  private constructor(private readonly root: SourceNode) {}

  static parse(file: string, revision: string, json: string, options: SourceLimits = {}): SourceDocument {
    const source = sourceRef(file, revision);
    const limits = bounds(options);
    if (Buffer.byteLength(json, 'utf8') > limits.maxBytes) fail('source-limit', source, 'JSON exceeds maxBytes');
    return new SourceDocument({ source, value: new StrictParser(json, source, limits).parse() });
  }

  static load(root: string, file: string, revision: string, options: SourceLimits = {}): SourceDocument {
    const source = sourceRef(file, revision);
    const limits = bounds(options);
    let input: string;
    try {
      const rootPath = realpathSync(root);
      const filePath = realpathSync(resolve(rootPath, file));
      const resolved = relative(rootPath, filePath);
      if (!resolved || isAbsolute(resolved) || resolved === '..' || resolved.startsWith('..' + sep)) {
        fail('source-path', source, 'Resolved file is outside the source root');
      }
      const descriptor = openSync(filePath, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
      try {
        const stat = fstatSync(descriptor);
        if (!stat.isFile()) fail('source-read', source, 'Source must be a regular file');
        if (stat.size > limits.maxBytes) fail('source-limit', source, 'JSON exceeds maxBytes');
        const bytes = Buffer.alloc(Math.min(stat.size + 1, limits.maxBytes + 1));
        let length = 0;
        while (length < bytes.length) {
          const count = readSync(descriptor, bytes, length, bytes.length - length, null);
          if (count === 0) break;
          length += count;
        }
        if (length > stat.size) fail('source-read', source, 'Source file grew while reading');
        input = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, length));
      } finally {
        closeSync(descriptor);
      }
    } catch (cause) {
      if (cause instanceof AdapterError) throw cause;
      throw new AdapterError({ code: 'source-read', source, message: 'Cannot read UTF-8 source file' }, { cause });
    }
    return this.parse(file, revision, input, limits);
  }

  at(pointer = ''): SourceNode {
    if (!pointer) return { ...this.root };
    const wanted = { ...this.root.source, pointer };
    if (!pointer.startsWith('/') || /~(?![01])/u.test(pointer)) fail('invalid-pointer', wanted, 'Invalid JSON Pointer');
    let current = this.root;
    for (const fragment of pointer.slice(1).split('/')) {
      const key = fragment.replaceAll('~1', '/').replaceAll('~0', '~');
      if (Array.isArray(current.value)) {
        if (!/^(?:0|[1-9][0-9]*)$/.test(key) || Number(key) >= current.value.length) {
          fail('invalid-pointer', wanted, 'Array index is absent');
        }
        current = nodeAt(current, key, current.value[Number(key)] as Json);
      } else {
        if (current.value === null || typeof current.value !== 'object' || current.value instanceof SourceNumber || !Object.hasOwn(current.value, key)) {
          fail('invalid-pointer', wanted, 'Object member is absent');
        }
        current = nodeAt(current, key, (current.value as JsonObject)[key]!);
      }
    }
    return current;
  }
}

export interface SymbolLocation {
  readonly scope: readonly string[];
  readonly name: string;
  readonly node: SourceNode;
}

function validSegment(segment: string): boolean {
  return segment.length > 0 && !/[\s:\0]/.test(segment);
}

export class SymbolTable {
  private readonly namespaces = new Map<string, Map<string, SymbolLocation>>();

  define(namespace: string, scope: readonly string[], name: string, node: SourceNode): string {
    if (![namespace, ...scope, name].every(validSegment)) fail('invalid-shape', node.source, 'Invalid symbol name or scope');
    const key = this.key([...scope, name]);
    let symbols = this.namespaces.get(namespace);
    if (!symbols) {
      symbols = new Map();
      this.namespaces.set(namespace, symbols);
    }
    if (symbols.has(key)) fail('duplicate-symbol', node.source, 'Duplicate symbol ' + namespace + ' ' + key);
    const definition = Object.freeze({ ...node, source: Object.freeze({ ...node.source }) });
    symbols.set(key, Object.freeze({ scope: Object.freeze([...scope]), name, node: definition }));
    return key;
  }

  resolve(namespace: string, from: readonly string[], reference: SourceNode): SymbolLocation {
    const name = expectString(reference);
    if (![namespace, ...from].every(validSegment)) fail('invalid-shape', reference.source, 'Invalid symbol namespace or scope');
    const symbols = this.namespaces.get(namespace);
    if (name.startsWith('::')) {
      const names = name.slice(2).split('::');
      if (!names.every(validSegment)) fail('invalid-shape', reference.source, 'Invalid qualified symbol reference');
      const match = symbols?.get(this.key(names));
      if (match) return match;
    } else {
      if (!validSegment(name)) fail('invalid-shape', reference.source, 'Expected an unqualified symbol or an absolute :: reference');
      for (let depth = from.length; depth >= 0; depth--) {
        const match = symbols?.get(this.key([...from.slice(0, depth), name]));
        if (match) return match;
      }
    }
    fail('missing-symbol', reference.source, 'Cannot resolve ' + namespace + ' reference ' + name);
  }

  private key(names: readonly string[]): string { return '::' + names.join('::'); }
}

type DomainKey<Domains extends object> = Extract<keyof Domains, string>;
export type ConversionMethod =
  | { readonly kind: 'direct' | 'normalized'; readonly reason?: string }
  | { readonly kind: 'inferred' | 'manual'; readonly reason: string };

export interface FieldRules {
  readonly required?: readonly string[];
  readonly optional?: readonly string[];
}

export type NodeConversion<T> =
  | { readonly status: 'converted'; readonly value: T }
  | { readonly status: 'ignored' };

export interface ConversionBinding {
  readonly scope?: readonly string[];
  readonly parameters?: Readonly<Record<string, Json>>;
}

export interface ConverterContext<Domains extends object> {
  readonly source: SourceRef;
  readonly type: string;
  /** Read a field declared required by this converter. */
  field(name: string): SourceNode;
  /** Read a field declared optional by this converter. */
  optional(name: string): SourceNode | undefined;
  /** Account for an unused source field explicitly, with its own provenance record. */
  ignoreField(name: string, reason: string): void;
  convert<K extends DomainKey<Domains>>(kind: K, node: SourceNode, binding?: ConversionBinding): NodeConversion<Domains[K]>;
  reference<K extends DomainKey<Domains>>(kind: K, namespace: string, reference: SourceNode, binding?: Pick<ConversionBinding, 'parameters'>): NodeConversion<Domains[K]>;
  parameter(reference: SourceNode): Json;
}

export interface TypeConverter<Domains extends object, T> {
  readonly fields: FieldRules;
  readonly method: ConversionMethod;
  convert(ctx: ConverterContext<Domains>): T;
}

export interface VisualRule {
  readonly fields: FieldRules;
  readonly reason: string;
  validate(node: SourceNode): boolean;
}

export interface ConversionDomain<Domains extends object, T> {
  readonly converters: Readonly<Record<string, TypeConverter<Domains, T>>>;
  readonly visual?: Readonly<Record<string, VisualRule>>;
  validate(output: unknown): output is T;
}

type DomainRules<Domains extends object> = { readonly [K in DomainKey<Domains>]: ConversionDomain<Domains, Domains[K]> };

export type ConversionRecord =
  | { readonly source: SourceRef; readonly domain: string; readonly type: string; readonly method: ConversionMethod }
  | { readonly source: SourceRef; readonly domain: string; readonly type: string; readonly ignored: 'visual' | 'field'; readonly reason: string };

export type ConversionResult<T> = NodeConversion<T> & { readonly records: readonly ConversionRecord[] };

interface ScopeBinding {
  readonly scope: readonly string[];
  readonly parameters: Readonly<Record<string, Json>>;
}

const own = <T>(entries: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.hasOwn(entries, key) ? entries[key] : undefined;

function assertFieldRules(fields: FieldRules): void {
  const names = [...fields.required ?? [], ...fields.optional ?? []];
  if (names.some(name => !name || name === '$type') || new Set(names).size !== names.length) {
    throw new TypeError('Converter fields must be unique, nonempty and exclude $type');
  }
}

function checkShape(node: SourceNode, object: JsonObject, fields: FieldRules): void {
  const allowed = new Set(['$type', ...fields.required ?? [], ...fields.optional ?? []]);
  for (const name of Object.keys(object)) {
    if (!allowed.has(name)) fail('unsupported-field', atKey(node.source, name), 'Field has no conversion rule: ' + name);
  }
  for (const name of fields.required ?? []) {
    if (!Object.hasOwn(object, name)) fail('invalid-shape', atKey(node.source, name), 'Missing required field: ' + name);
  }
}

export interface AdapterOptions {
  readonly symbols?: SymbolTable;
  readonly maxConversions?: number;
  readonly maxDepth?: number;
}

export class SourceAdapter<Domains extends object> {
  private readonly symbols: SymbolTable;
  private readonly maxConversions: number;
  private readonly maxDepth: number;

  constructor(private readonly domains: DomainRules<Domains>, options: AdapterOptions = {}) {
    this.symbols = options.symbols ?? new SymbolTable();
    this.maxConversions = limit(options.maxConversions ?? 50_000, 'maxConversions', 1_000_000);
    this.maxDepth = limit(options.maxDepth ?? 96, 'maxDepth', 256);
    for (const key of Object.keys(domains) as DomainKey<Domains>[]) {
      const domain = domains[key];
      for (const [type, converter] of Object.entries(domain.converters)) {
        assertFieldRules(converter.fields);
        if (domain.visual && Object.hasOwn(domain.visual, type)) throw new TypeError('Type has both conversion and visual rules: ' + type);
        if ((converter.method.kind === 'manual' || converter.method.kind === 'inferred') && !converter.method.reason.trim()) {
          throw new TypeError('Manual and inferred conversion rules require a reason');
        }
      }
      for (const rule of Object.values(domain.visual ?? {})) {
        assertFieldRules(rule.fields);
        if (!rule.reason.trim()) throw new TypeError('Visual rule requires a reason');
      }
    }
  }

  convert<K extends DomainKey<Domains>>(kind: K, root: SourceNode, binding: ConversionBinding = {}): ConversionResult<Domains[K]> {
    const records: ConversionRecord[] = [];
    const active = new Set<string>();
    let converted = 0;
    const step = <Domain extends DomainKey<Domains>>(
      domainName: Domain, node: SourceNode, scope: ScopeBinding,
    ): NodeConversion<Domains[Domain]> => {
      if (!Object.hasOwn(this.domains, domainName)) fail('unsupported-type', node.source, 'Unknown domain ' + domainName);
      if (active.size >= this.maxDepth || ++converted > this.maxConversions) {
        fail('source-limit', node.source, 'Conversion exceeds depth or work limits');
      }
      const source = node.source;
      const key = JSON.stringify([domainName, source.revision, source.file, source.pointer]);
      if (active.has(key)) fail('reference-cycle', source, 'Conversion revisits an active source node');
      active.add(key);
      try {
        const domain = this.domains[domainName];
        const object = expectObject(node);
        const typeSource = atKey(source, '$type');
        if (!Object.hasOwn(object, '$type')) fail('invalid-shape', typeSource, 'Missing $type');
        const type = expectString({ source: typeSource, value: object.$type! });
        const rule = own(domain.converters, type);
        if (!rule) {
          const visual = own(domain.visual ?? {}, type);
          if (!visual) fail('unsupported-type', typeSource, 'No ' + domainName + ' converter for ' + type);
          checkShape(node, object, visual.fields);
          if (!visual.validate(node)) fail('unsupported-field', source, 'Visual node does not match its allowlisted shape');
          records.push({ source, domain: domainName, type, ignored: 'visual', reason: visual.reason });
          return { status: 'ignored' };
        }

        checkShape(node, object, rule.fields);
        const consumed = new Set(['$type']);
        const read = (name: string): SourceNode => {
          consumed.add(name);
          return nodeAt(node, name, object[name]!);
        };
        const ctx: ConverterContext<Domains> = {
          source, type,
          field: name => {
            if (!rule.fields.required?.includes(name)) fail('converter-error', atKey(source, name), 'Field was not declared as required');
            return read(name);
          },
          optional: name => {
            if (!rule.fields.optional?.includes(name)) fail('converter-error', atKey(source, name), 'Field was not declared as optional');
            return Object.hasOwn(object, name) ? read(name) : undefined;
          },
          ignoreField: (name, reason) => {
            if (name === '$type' || !Object.hasOwn(object, name) || !reason.trim()) {
              fail('converter-error', atKey(source, name), 'Ignoring a field requires an allowed field and explicit reason');
            }
            consumed.add(name);
            records.push({ source: atKey(source, name), domain: domainName, type, ignored: 'field', reason });
          },
          convert: (childKind, child, changes) => step(childKind, child, { ...scope, ...changes }),
          reference: (childKind, namespace, ref, changes) => {
            const match = this.symbols.resolve(namespace, scope.scope, ref);
            return step(childKind, match.node, { ...scope, ...changes, scope: match.scope });
          },
          parameter: ref => {
            const name = expectString(ref);
            if (!Object.hasOwn(scope.parameters, name)) fail('missing-parameter', ref.source, 'Unbound parameter ' + name);
            return scope.parameters[name]!;
          },
        };
        const output = rule.convert(ctx);
        for (const name of Object.keys(object)) {
          if (!consumed.has(name)) fail('unsupported-field', atKey(source, name), 'Converter did not account for field: ' + name);
        }
        if (!domain.validate(output)) fail('invalid-output', source, 'Converter output failed ' + domainName + ' validation');
        records.push({ source, domain: domainName, type, method: { ...rule.method } });
        return { status: 'converted', value: output };
      } catch (cause) {
        if (cause instanceof AdapterError) throw cause;
        throw new AdapterError({ code: 'converter-error', source, message: 'Converter threw while processing source' }, { cause });
      } finally {
        active.delete(key);
      }
    };
    const result = step(kind, root, { scope: binding.scope ?? [], parameters: binding.parameters ?? {} });
    return { ...result, records };
  }
}

export type ArithmeticExpression = (
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'binary'; readonly operator: 'add' | 'multiply'; readonly left: ArithmeticExpression; readonly right: ArithmeticExpression }
) & { readonly source: SourceRef };

/** Illustrative postfix program with an explicitly limited, generic instruction set. */
export function readPostfix(
  program: SourceNode, readParameter: (name: SourceNode) => Json, maxAstDepth = 96,
): ArithmeticExpression {
  const depthLimit = limit(maxAstDepth, 'maxAstDepth', 256);
  const stack: { readonly expression: ArithmeticExpression; readonly depth: number }[] = [];
  for (const instruction of expectArray(program)) {
    const fields = expectObject(instruction);
    const opcodeField = atKey(instruction.source, 'opcode');
    if (!Object.hasOwn(fields, 'opcode')) fail('invalid-shape', opcodeField, 'Postfix instruction requires an opcode');
    const opcode = expectString({ source: opcodeField, value: fields.opcode! });
    let payload: string | undefined;
    switch (opcode) {
      case 'constant': payload = 'value'; break;
      case 'parameter': payload = 'name'; break;
      case 'add':
      case 'multiply': break;
      default: fail('unsupported-opcode', opcodeField, 'Unknown arithmetic opcode ' + opcode);
    }
    for (const name of Object.keys(fields)) {
      if (name !== 'opcode' && name !== payload) fail('unsupported-field', atKey(instruction.source, name), 'Unexpected opcode field ' + name);
    }
    if (payload) {
      const source = atKey(instruction.source, payload);
      if (!Object.hasOwn(fields, payload)) fail('invalid-shape', source, 'Missing opcode operand');
      const valueNode = { source, value: fields[payload]! };
      const value = opcode === 'constant' ? valueNode.value : readParameter(valueNode);
      stack.push({ depth: 1, expression: { kind: 'number', value: expectNumber({ source, value }), source } });
    } else if (opcode === 'add' || opcode === 'multiply') {
      const right = stack.pop();
      const left = stack.pop();
      if (!left || !right) fail('invalid-shape', instruction.source, 'Postfix stack underflow');
      const depth = Math.max(left.depth, right.depth) + 1;
      if (depth > depthLimit) fail('source-limit', instruction.source, 'Postfix expression exceeds maxAstDepth');
      stack.push({ depth, expression: {
        kind: 'binary', operator: opcode, source: opcodeField, left: left.expression, right: right.expression,
      } });
    }
  }
  if (stack.length !== 1) fail('invalid-shape', program.source, 'Postfix program must leave exactly one result');
  return stack[0]!.expression;
}
