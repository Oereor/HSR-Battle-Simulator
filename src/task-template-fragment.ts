import { createHash } from 'node:crypto';
import {
  AdapterError, expectArray, expectObject, expectString, SourceAdapter, type ConversionRecord, type SourceNode, type SourceRef,
} from './adapter.js';
import { attackDataDomain, attackTaskConverters, validAttackFragment, type AttackFragmentBindings, type AttackFragmentDomains } from './attack-fragment.js';
import type { Task, TaskListTemplate } from './model.js';
import { modifierTaskConverters, validModifierTask, type ModifierTask, type ModifierTaskBindings } from './modifier-task-fragment.js';
import { member } from './parameter-source.js';
import { predicateFragmentDomain, type PredicateFragmentBindings, type PredicateFragmentDomains } from './predicate-fragment.js';
import type { PostfixBinding, PostfixCompileOptions } from './postfix-fragment.js';
import { propertyTaskConverters, validPropertyAssignment, type PropertyAssignment, type PropertyReadBindings } from './property-read-fragment.js';
import { targetFragmentDomain } from './target-fragment.js';
import { validExpression, validPredicateFragment, validTarget } from './target-validation.js';
import { compileTemplateArguments, type TemplateArgumentRecord } from './template-arguments.js';
import { validVariableWrite, variableWriteConverters, type VariableAssignment, type VariableWriteBindings } from './variable-write-fragment.js';

const includeType = 'RPG.GameCore.IncludeTaskListTemplate';
type TemplateCall = Extract<Task, { type: 'template' }>;
type ConditionalTask = Extract<Task, { type: 'if' }>;
type FragmentTask = TemplateCall | ConditionalTask | ModifierTask | PropertyAssignment | VariableAssignment | Extract<Task, { type: 'attack' }>;
interface TemplateDomains extends AttackFragmentDomains, PredicateFragmentDomains { readonly task: FragmentTask }

function symbol(node: SourceNode): string {
  const name = expectString(node);
  if (!name.trim()) throw new AdapterError({ code: 'invalid-shape', source: node.source, message: 'Empty template name' });
  return name;
}

/** The caller supplies the exact array containers visible to this static link. */
export class TaskTemplateSourceScope {
  readonly #revision: string;
  readonly #locations: readonly SourceRef[];
  readonly #definitions = new Map<string, SourceNode[]>();

  constructor(containers: readonly SourceNode[]) {
    const first = containers[0];
    if (!first) throw new RangeError('At least one task template container is required');
    this.#revision = first.source.revision;
    const seen = new Set<string>();
    this.#locations = containers.map(container => {
      const source = container.source;
      if (source.revision !== this.#revision) {
        throw new AdapterError({ code: 'invalid-shape', source, message: 'Template containers must share a revision', related: [first.source] });
      }
      const id = JSON.stringify([source.file, source.pointer]);
      if (seen.has(id)) throw new AdapterError({ code: 'duplicate-symbol', source, message: 'Template container supplied twice' });
      seen.add(id);
      for (const definition of expectArray(container)) {
        const name = symbol(member(definition, 'Name'));
        const matches = this.#definitions.get(name) ?? [];
        matches.push(definition);
        this.#definitions.set(name, matches);
      }
      return { ...source };
    });
  }

  require(reference: SourceNode): SourceNode {
    if (reference.source.revision !== this.#revision) {
      throw new AdapterError({ code: 'invalid-shape', source: reference.source,
        message: 'Template reference and scope must share a revision', related: this.#locations });
    }
    const name = symbol(reference);
    const matches = this.#definitions.get(name) ?? [];
    if (matches.length !== 1) {
      throw new AdapterError({ code: matches.length ? 'ambiguous-symbol' : 'missing-symbol', source: reference.source,
        message: (matches.length ? 'Ambiguous template ' : 'Unresolved template ') + name,
        related: matches.length ? matches.map(entry => entry.source) : this.#locations });
    }
    return matches[0]!;
  }
}

export interface CompiledTaskTemplateFragment {
  readonly call: TemplateCall;
  readonly templates: readonly TaskListTemplate[];
  readonly records: readonly ConversionRecord[];
  readonly argumentRecords?: readonly TemplateArgumentRecord[];
}

export interface CompiledTaskTemplateFragments {
  readonly calls: readonly TemplateCall[];
  readonly templates: readonly TaskListTemplate[];
  readonly records: readonly ConversionRecord[];
  readonly argumentRecords?: readonly TemplateArgumentRecord[];
}

export interface TaskTemplateFragmentBindings extends ModifierTaskBindings {
  readonly propertyReads?: Omit<PropertyReadBindings, 'targetAliases'>;
  readonly attacks?: Omit<AttackFragmentBindings, 'targetAliases'>;
  readonly variableWrites?: Omit<VariableWriteBindings, 'targetAliases'>;
  readonly predicates?: Omit<PredicateFragmentBindings, 'targetAliases'>;
  readonly templateArguments?: {
    readonly formals: ReadonlyMap<string, ReadonlyMap<string, string>>;
    readonly parameters?: ReadonlyMap<number, PostfixBinding>;
    readonly postfix?: PostfixCompileOptions;
  };
}

function validFragmentTask(value: unknown): value is FragmentTask {
  if (validModifierTask(value) || validPropertyAssignment(value) || validVariableWrite(value) || validAttackFragment(value)) return true;
  if (value && typeof value === 'object' && 'type' in value && value.type === 'if') {
    const fields = Object.getOwnPropertyDescriptors(value);
    return validPredicateFragment(fields.predicate?.value) && Array.isArray(fields.then?.value)
      && (!fields.else || Array.isArray(fields.else.value));
  }
  return !!value && typeof value === 'object' && 'type' in value && value.type === 'template'
    && 'template' in value && typeof value.template === 'string'
    && 'args' in value && !!value.args && typeof value.args === 'object' && !Array.isArray(value.args)
    && Object.values(value.args).every(validExpression)
    && (!('targets' in value) || validTarget(value.targets));
}

/** Link calls that share project bindings and compile each reached definition once. */
export function compileTaskTemplateFragments(nodes: readonly SourceNode[], scope: TaskTemplateSourceScope,
  bindings: TaskTemplateFragmentBindings = {}): CompiledTaskTemplateFragments {
  const definitions = new Map<string, TaskListTemplate>();
  const active = new Set<string>();
  const argumentRecords: TemplateArgumentRecord[] = [];
  const attacks: TaskTemplateFragmentBindings['attacks'] = Object.getOwnPropertyDescriptor(bindings, 'attacks')?.value;
  const variableWrites: TaskTemplateFragmentBindings['variableWrites'] = Object.getOwnPropertyDescriptor(bindings, 'variableWrites')?.value;
  const predicates: TaskTemplateFragmentBindings['predicates'] = Object.getOwnPropertyDescriptor(bindings, 'predicates')?.value;
  const argumentBindings: TaskTemplateFragmentBindings['templateArguments'] =
    Object.getOwnPropertyDescriptor(bindings, 'templateArguments')?.value;
  const adapter = new SourceAdapter<TemplateDomains>({
    target: targetFragmentDomain(bindings.targetAliases ?? {}),
    attackData: attackDataDomain(attacks ?? {}),
    predicate: predicateFragmentDomain(predicates ?? {}),
    task: {
      validate: validFragmentTask,
      converters: {
        ...modifierTaskConverters(bindings.modifiers ?? {}),
        ...propertyTaskConverters(bindings.propertyReads ?? {}),
        ...variableWriteConverters(variableWrites ?? {}),
        ...attackTaskConverters,
        'RPG.GameCore.PredicateTaskList': {
          fields: { required: ['Predicate'], optional: ['SuccessTaskList', 'FailedTaskList'] },
          method: { kind: 'inferred', reason: 'Evaluate the project predicate once and execute only the selected ordered branch' },
          convert: ctx => {
            const source = ctx.field('Predicate');
            const predicate = ctx.convert('predicate', source);
            if (predicate.status === 'ignored') throw new AdapterError({ code: 'invalid-output', source: source.source,
              message: 'Branch predicate cannot be ignored' });
            const success = ctx.optional('SuccessTaskList');
            const failure = ctx.optional('FailedTaskList');
            if (!success && !failure) throw new AdapterError({ code: 'invalid-shape', source: ctx.source, message: 'Expected at least one branch' });
            const branch = (node: SourceNode) => expectArray(node).map(child => {
              const result = ctx.convert('task', child);
              if (result.status === 'converted') return result.value;
              throw new AdapterError({ code: 'invalid-output', source: child.source, message: 'Branch task cannot be ignored' });
            });
            return { type: 'if', predicate: predicate.value, then: success ? branch(success) : [],
              ...(failure && { else: branch(failure) }), sourceRef: ctx.source };
          },
        },
        [includeType]: {
          fields: { required: ['Name'], optional: ['ParamTarget', 'DynamicValues'] },
          method: { kind: 'inferred', reason: 'Invoke the linked project template with call-local targets and explicitly bound numeric arguments' },
          convert: ctx => {
            const reference = ctx.field('Name');
            const definition = scope.require(reference);
            const { revision, file, pointer } = definition.source;
            const key = JSON.stringify([revision, file, pointer]);
            if (active.has(key)) {
              throw new AdapterError({ code: 'reference-cycle', source: reference.source,
                message: 'Template link revisits an active definition', related: [definition.source] });
            }
            const selection = ctx.optional('ParamTarget');
            const target = selection && ctx.convert('target', selection);
            if (target?.status === 'ignored') {
              throw new AdapterError({ code: 'invalid-output', source: selection!.source, message: 'Template target cannot be ignored' });
            }
            const values = ctx.optional('DynamicValues');
            const formals = argumentBindings?.formals.get(expectString(reference));
            if (values && !formals) {
              throw new AdapterError({ code: 'unsupported-field', source: values.source, message: 'Template has no explicit argument binding' });
            }
            if (!values && formals?.size) {
              throw new AdapterError({ code: 'invalid-shape', source: { ...ctx.source, pointer: ctx.source.pointer + '/DynamicValues' },
                message: 'Template call omits its bound arguments' });
            }
            const arguments_ = values && formals ? compileTemplateArguments(values, formals, argumentBindings?.parameters, argumentBindings?.postfix) : undefined;
            const parameters = arguments_?.parameters ?? [];
            let template = definitions.get(key);
            if (!template) {
              for (const field of Object.keys(expectObject(definition))) {
                if (field !== 'Name' && field !== 'TaskList') {
                  throw new AdapterError({ code: 'unsupported-field', source: member(definition, field).source,
                    message: 'Unsupported template definition field ' + field });
                }
              }
              active.add(key);
              const tasks = expectArray(member(definition, 'TaskList')).map(child => {
                const compiled = ctx.convert('task', child);
                if (compiled.status === 'converted') return compiled.value;
                throw new AdapterError({ code: 'invalid-output', source: child.source, message: 'A template task cannot be ignored' });
              });
              active.delete(key);
              const signature = parameters.length === 0 ? [key, tasks] : [key, parameters, tasks];
              const hash = createHash('sha256').update(JSON.stringify(signature)).digest('hex');
              template = { id: '::source-template::' + hash, sourceRef: definition.source, parameters, tasks };
              definitions.set(key, template);
            }
            if (arguments_) argumentRecords.push(...arguments_.records);
            return { type: 'template', template: template.id, args: arguments_?.args ?? {}, sourceRef: ctx.source,
              ...(parameters.length > 0 && { argumentType: 'number' }),
              ...(target ? { targets: target.value } : {}) };
          },
        },
      },
    },
  });
  const records: ConversionRecord[] = [];
  const calls = Array.from(nodes, node => {
    const type = member(node, '$type');
    if (expectString(type) !== includeType) {
      throw new AdapterError({ code: 'unsupported-type', source: type.source, message: 'Expected a template call' });
    }
    const result = adapter.convert('task', node);
    if (result.status !== 'converted' || result.value.type !== 'template') {
      throw new AdapterError({ code: 'invalid-output', source: node.source, message: 'Expected a linked template call' });
    }
    for (const record of result.records) records.push(record);
    return result.value;
  });
  return { calls, templates: [...definitions.values()], records, ...(argumentRecords.length > 0 && { argumentRecords }) };
}

export function compileTaskTemplateFragment(node: SourceNode, scope: TaskTemplateSourceScope,
  bindings: TaskTemplateFragmentBindings = {}): CompiledTaskTemplateFragment {
  const { calls, ...result } = compileTaskTemplateFragments([node], scope, bindings);
  return { call: calls[0]!, ...result };
}
