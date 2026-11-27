import {
  AdapterError, expectArray, expectNumber, expectObject, expectString, SourceAdapter, SymbolTable,
  type ConversionRecord, type ConverterContext, type Json, type NodeConversion, type SourceNode,
} from './adapter.js';
import type {
  AbilityDefinition, BattleConfig, EntityDefinition, Expression, Scope, SkillDefinition, Target, Task, TaskListTemplate,
} from './model.js';
import { validTarget } from './target-validation.js';

interface PackDomains {
  readonly pack: BattleConfig;
  readonly unit: EntityDefinition;
  readonly move: SkillDefinition;
  readonly program: AbilityDefinition;
  readonly snippet: TaskListTemplate;
  readonly task: Task;
  readonly amount: Expression;
  readonly target: Target;
}

type PackContext = ConverterContext<PackDomains>;
type DefinitionDomain = 'unit' | 'move' | 'program' | 'snippet';

export interface BattlePackOptions {
  readonly namespace?: readonly string[];
}

export interface CompiledBattlePack {
  readonly config: BattleConfig;
  readonly records: readonly ConversionRecord[];
}

function invalid(node: SourceNode, message: string): never {
  throw new AdapterError({ code: 'invalid-shape', source: node.source, message });
}

function child(node: SourceNode, name: string, value: Json): SourceNode {
  const segment = name.replaceAll('~', '~0').replaceAll('/', '~1');
  return { source: { ...node.source, pointer: node.source.pointer + '/' + segment }, value };
}

function member(node: SourceNode, name: string): SourceNode {
  const object = expectObject(node);
  if (!Object.hasOwn(object, name)) invalid(child(node, name, null), 'Missing required field: ' + name);
  return child(node, name, object[name]!);
}

function nonempty(node: SourceNode): string {
  const value = expectString(node);
  if (!value.length) invalid(node, 'Expected a nonempty string');
  return value;
}

function choice<const T extends string>(node: SourceNode, choices: readonly T[]): T {
  const value = expectString(node);
  const selected = choices.find(candidate => candidate === value);
  if (selected === undefined) invalid(node, 'Expected one of ' + choices.join(', '));
  return selected;
}

function nonnegative(node: SourceNode): number {
  const value = expectNumber(node);
  if (value < 0) invalid(node, 'Expected a nonnegative number');
  return value;
}

function positive(node: SourceNode): number {
  const value = expectNumber(node);
  if (value <= 0) invalid(node, 'Expected a positive number');
  return value;
}

function dictionary<T>(node: SourceNode, read: (entry: SourceNode, name: string) => T): Record<string, T> {
  return Object.fromEntries(Object.entries(expectObject(node)).map(([name, value]) => {
    const entry = child(node, name, value);
    if (!name.length) invalid(entry, 'An argument name cannot be empty');
    return [name, read(entry, name)];
  }));
}

function uniqueNames(node: SourceNode): string[] {
  const names = new Set<string>();
  for (const item of expectArray(node)) {
    const name = nonempty(item);
    if (names.has(name)) invalid(item, 'Duplicate parameter ' + name);
    names.add(name);
  }
  return [...names];
}

function required<T>(node: SourceNode, converted: NodeConversion<T>): T {
  if (converted.status !== 'converted') invalid(node, 'A battle definition cannot be ignored');
  return converted.value;
}

function taskList(ctx: PackContext, list: SourceNode, bindings?: Readonly<Record<string, Json>>): Task[] {
  return expectArray(list).flatMap(task => {
    const result = ctx.convert('task', task, bindings === undefined ? undefined : { parameters: bindings });
    return result.status === 'converted' ? [{ ...result.value, sourceRef: task.source }] : [];
  });
}

function target(ctx: PackContext): Target {
  const field = ctx.field('target');
  return required(field, ctx.convert('target', field));
}

function amount(ctx: PackContext, field: SourceNode): Expression {
  return required(field, ctx.convert('amount', field));
}

function isRecord(kind: string, value: unknown): boolean {
  return value !== null && typeof value === 'object' && Object.hasOwn(value, kind);
}

// Source argument names cannot be empty. Reserve that key for the binding scope.
const scopeBinding = '';
const direct = { kind: 'direct' } as const;
const normalized = { kind: 'normalized' } as const;

/**
 * Compiles the original Arena source format. Each compilation has its own symbol
 * scope and returns fresh IR plus source records without touching battle state.
 */
export function compileBattlePack(root: SourceNode, options: BattlePackOptions = {}): CompiledBattlePack {
  const symbols = new SymbolTable();
  const scope = [...(options.namespace ?? [])];
  const qualify = (segments: readonly string[], name: string) => '::' + [...segments, name].join('::');
  const reference = (kind: DefinitionDomain, node: SourceNode) => symbols.resolve(kind, scope, node);
  const refId = (kind: DefinitionDomain, node: SourceNode) => {
    const symbol = reference(kind, node);
    return qualify(symbol.scope, symbol.name);
  };
  const id = (ctx: PackContext) => qualify(scope, expectString(ctx.field('name')));

  const definitions = (kind: DefinitionDomain, nodes: readonly SourceNode[]) => {
    for (const node of nodes) symbols.define(kind, scope, expectString(member(node, 'name')), node);
  };
  const argumentsFor = (ctx: PackContext, kind: 'program' | 'snippet', to: SourceNode,
    args: SourceNode | undefined): Record<string, Expression> => {
    const target = reference(kind, to).node;
    const key = kind === 'program' ? 'parameters' : 'inputs';
    const object = expectObject(target);
    const labels = object[key] === undefined ? [] : kind === 'program'
      ? Object.keys(expectObject(member(target, key))) : uniqueNames(member(target, key));
    const values = args ? dictionary(args, (field, label) => {
      if (!labels.includes(label)) invalid(field, 'Unknown argument ' + label);
      return amount(ctx, field);
    }) : {};
    if (kind === 'snippet') {
      for (const label of labels) {
        if (!Object.hasOwn(values, label)) invalid(args ?? to, 'Missing snippet argument ' + label);
      }
    }
    return values;
  };

  const adapter = new SourceAdapter<PackDomains>({
    pack: {
      validate: (value): value is BattleConfig => isRecord('entities', value) && isRecord('initial', value)
        && isRecord('abilities', value) && isRecord('skills', value),
      converters: {
        Arena: {
          fields: { required: ['units', 'moves', 'programs', 'start'], optional: ['snippets', 'phase'] },
          method: normalized,
          convert: ctx => {
            const units = expectArray(ctx.field('units'));
            const moves = expectArray(ctx.field('moves'));
            const programs = expectArray(ctx.field('programs'));
            const sourceSnippets = ctx.optional('snippets');
            const snippets = sourceSnippets ? expectArray(sourceSnippets) : [];
            const phase = ctx.optional('phase');
            definitions('unit', units);
            definitions('move', moves);
            definitions('program', programs);
            definitions('snippet', snippets);
            return {
              entities: units.map(node => required(node, ctx.convert('unit', node))),
              skills: moves.map(node => required(node, ctx.convert('move', node))),
              abilities: programs.map(node => required(node, ctx.convert('program', node))),
              templates: snippets.map(node => required(node, ctx.convert('snippet', node))),
              initial: expectArray(ctx.field('start')).map(node => refId('unit', node)),
              ...(phase ? { phase: nonempty(phase) } : {}),
            };
          },
        },
      },
    },
    unit: {
      validate: (value): value is EntityDefinition => isRecord('id', value) && isRecord('kind', value) && isRecord('team', value),
      converters: {
        Unit: {
          fields: { required: ['name', 'side', 'health', 'moves'], optional: ['initiative', 'kind', 'speed'] },
          method: normalized,
          convert: ctx => {
            const initiative = ctx.optional('initiative');
            const speed = ctx.optional('speed');
            const kind = ctx.optional('kind');
            const team = choice(ctx.field('side'), ['allies', 'enemies']);
            return {
              id: id(ctx), team, kind: kind ? choice(kind, ['avatar', 'monster', 'battleEvent', 'servant']) : team === 'allies' ? 'avatar' : 'monster',
              hp: positive(ctx.field('health')),
              skills: expectArray(ctx.field('moves')).map(node => refId('move', node)),
              ...(speed ? { stats: { speed: nonnegative(speed) } } : {}),
              ...(initiative ? { action: { gauge: positive(initiative) } } : {}),
            };
          },
        },
      },
    },
    move: {
      validate: (value): value is SkillDefinition => isRecord('ability', value) && isRecord('kind', value) && isRecord('id', value),
      converters: {
        Move: {
          fields: { required: ['name', 'kind', 'program', 'selection'], optional: ['preparation'] },
          method: normalized,
          convert: ctx => {
            const preparation = ctx.optional('preparation');
            return {
              id: id(ctx),
              kind: choice(ctx.field('kind'), ['basic', 'skill', 'ultimate']),
              ability: refId('program', ctx.field('program')),
              target: choice(ctx.field('selection'), ['none', 'ally', 'enemy', 'any']),
              ...(preparation ? { prepareAbility: refId('program', preparation) } : {}),
            };
          },
        },
      },
    },
    program: {
      validate: (value): value is AbilityDefinition => isRecord('id', value) && isRecord('tasks', value),
      converters: {
        Program: {
          fields: { required: ['name', 'body'], optional: ['parameters', 'enter', 'complete', 'cancel'] },
          method: normalized,
          convert: ctx => {
            const sourceParameters = ctx.optional('parameters');
            const parameters = sourceParameters ? dictionary(sourceParameters, expectNumber) : {};
            const bindings: Readonly<Record<string, Json>> = { ...parameters, [scopeBinding]: 'parameter' };
            const enter = ctx.optional('enter');
            const complete = ctx.optional('complete');
            const cancel = ctx.optional('cancel');
            return {
              id: id(ctx), sourceRef: ctx.source, parameters, tasks: taskList(ctx, ctx.field('body'), bindings),
              ...(enter ? { onEnter: taskList(ctx, enter, bindings) } : {}),
              ...(complete ? { onComplete: taskList(ctx, complete, bindings) } : {}),
              ...(cancel ? { onCancel: taskList(ctx, cancel, bindings) } : {}),
            };
          },
        },
      },
    },
    snippet: {
      validate: (value): value is TaskListTemplate => isRecord('id', value) && isRecord('parameters', value) && isRecord('tasks', value),
      converters: {
        Snippet: {
          fields: { required: ['name', 'inputs', 'body'] },
          method: normalized,
          convert: ctx => {
            const parameters = uniqueNames(ctx.field('inputs'));
            return {
              id: id(ctx), sourceRef: ctx.source, parameters,
              tasks: taskList(ctx, ctx.field('body'), { ...Object.fromEntries(parameters.map(name => [name, 0])), [scopeBinding]: 'template' }),
            };
          },
        },
      },
    },
    task: {
      validate: (value): value is Task => isRecord('type', value),
      visual: {
        Cue: {
          fields: { required: ['label'] },
          reason: 'Cue only names a presentation marker in the Arena source format',
          validate: node => typeof expectObject(node).label === 'string',
        },
      },
      converters: {
        Damage: {
          fields: { required: ['target', 'amount'] },
          method: normalized,
          convert: ctx => ({ type: 'damage', target: target(ctx), amount: amount(ctx, ctx.field('amount')) }),
        },
        Heal: {
          fields: { required: ['target', 'amount'] },
          method: normalized,
          convert: ctx => ({ type: 'heal', target: target(ctx), amount: amount(ctx, ctx.field('amount')) }),
        },
        Call: {
          fields: { required: ['program'], optional: ['args'] },
          method: normalized,
          convert: ctx => {
            const program = ctx.field('program');
            return { type: 'triggerAbility', ability: refId('program', program),
              args: argumentsFor(ctx, 'program', program, ctx.optional('args')) };
          },
        },
        Use: {
          fields: { required: ['snippet', 'args'] },
          method: normalized,
          convert: ctx => {
            const snippet = ctx.field('snippet');
            return { type: 'template', template: refId('snippet', snippet),
              args: argumentsFor(ctx, 'snippet', snippet, ctx.field('args')) };
          },
        },
      },
    },
    amount: {
      validate: (value): value is Expression => isRecord('kind', value),
      converters: {
        Value: {
          fields: { required: ['number'] },
          method: direct,
          convert: ctx => ({ kind: 'literal', value: expectNumber(ctx.field('number')) }),
        },
        Sum: {
          fields: { required: ['left', 'right'] },
          method: normalized,
          convert: ctx => ({ kind: 'binary', op: '+', left: amount(ctx, ctx.field('left')), right: amount(ctx, ctx.field('right')) }),
        },
        Input: {
          fields: { required: ['name'] },
          method: normalized,
          convert: ctx => {
            const ref = ctx.field('name');
            const name = nonempty(ref);
            ctx.parameter(ref);
            const binding = ctx.parameter({ source: ref.source, value: scopeBinding });
            if (binding !== 'parameter' && binding !== 'template') invalid(ref, 'Input requires a parameter binding');
            const scope: Scope = binding;
            return { kind: 'var', scope, name };
          },
        },
      },
    },
    target: {
      validate: validTarget,
      converters: {
        Source: { fields: {}, method: direct, convert: () => ({ kind: 'self' }) },
        Selection: { fields: {}, method: direct, convert: () => ({ kind: 'selected' }) },
        Opponents: { fields: {}, method: direct, convert: () => ({ kind: 'enemies' }) },
      },
    },
  }, { symbols });
  const result = adapter.convert('pack', root, { scope });
  return { config: required(root, result), records: result.records };
}
