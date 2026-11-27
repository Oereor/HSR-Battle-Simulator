import { isEventValueField } from './events.js';
import { entityValueFields, scopeNames, statNames, type Expression, type Predicate, type Target } from './model.js';

type Data = Record<string, unknown>;
const maxNodes = 50_000;
const integer = (n: unknown): boolean => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const number = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n);
const text = (name: unknown): name is string => typeof name === 'string' && name.length > 0;
const stat = (name: unknown): boolean => statNames.some(key => name === key);

function ownData(node: object, key: string): boolean {
  const prop = Object.getOwnPropertyDescriptor(node, key);
  return prop?.enumerable === true && Object.hasOwn(prop, 'value');
}

function record(node: unknown): node is Data {
  if (node === null || typeof node !== 'object' || Array.isArray(node)) return false;
  const prototype = Object.getPrototypeOf(node);
  if (prototype !== null && prototype !== Object.prototype) return false;
  const fields = Reflect.ownKeys(node);
  return fields.length <= maxNodes && fields.every(key => typeof key === 'string' && ownData(node, key));
}

function fields(node: Data, ...allowed: string[]): boolean {
  return Object.keys(node).every(key => allowed.includes(key));
}

function resource(node: unknown): boolean {
  if (!record(node)) return false;
  if (node.kind === 'special') return fields(node, 'kind', 'key') && text(node.key);
  return fields(node, 'kind') && ['energy', 'teamBP', 'entityBP'].some(kind => kind === node.kind);
}

function denseArray(node: unknown): node is unknown[] {
  if (!Array.isArray(node) || Object.getPrototypeOf(node) !== Array.prototype || node.length > maxNodes
      || Reflect.ownKeys(node).length !== node.length + 1) return false;
  for (let index = 0; index < node.length; index++) {
    if (!ownData(node, String(index))) return false;
  }
  return true;
}

function syntaxNodeCount(value: unknown, domain: 'target' | 'expression' | 'predicate'): number | undefined {
  const active = new Set<object>();
  let seen = 0;

  function visit(node: unknown, depth: number, check: (obj: Data, depth: number) => boolean): boolean {
    if (depth > 96 || ++seen > maxNodes || !record(node) || active.has(node)) return false;
    active.add(node);
    try {
      return check(node, depth + 1);
    } finally {
      active.delete(node);
    }
  }

  function extension(node: Data, depth: number): boolean {
    return fields(node, 'kind', 'name', 'arguments') && text(node.name) && (node.arguments === undefined
      || visit(node.arguments, depth, (args, next) => Object.values(args).every(item => visit(item, next, expression))));
  }

  function expression(node: Data, depth: number): boolean {
    switch (node.kind) {
      case 'literal': return fields(node, 'kind', 'value')
        && (typeof node.value === 'boolean' || typeof node.value === 'string' || number(node.value));
      case 'random': return fields(node, 'kind');
      case 'var': return fields(node, 'kind', 'scope', 'name', 'scopeTarget') && text(node.name)
        && scopeNames.some(scope => scope === node.scope) && (node.scopeTarget === undefined || visit(node.scopeTarget, depth, target));
      case 'entityVariable': return fields(node, 'kind', 'target', 'name') && text(node.name) && visit(node.target, depth, target);
      case 'stat': return fields(node, 'kind', 'target', 'stat') && stat(node.stat) && visit(node.target, depth, target);
      case 'entityValue': return fields(node, 'kind', 'target', 'field') && entityValueFields.some(field => field === node.field)
        && visit(node.target, depth, target);
      case 'resource': return fields(node, 'kind', 'target', 'resource') && resource(node.resource)
        && visit(node.target, depth, target);
      case 'count': return fields(node, 'kind', 'target') && visit(node.target, depth, target);
      case 'eventValue': return fields(node, 'kind', 'event', 'field') && isEventValueField(node.event, node.field);
      case 'negate': return fields(node, 'kind', 'value') && visit(node.value, depth, expression);
      case 'binary': return fields(node, 'kind', 'op', 'left', 'right')
        && ['+', '-', '*', '/', 'min', 'max'].some(op => op === node.op)
        && visit(node.left, depth, expression) && visit(node.right, depth, expression);
      case 'extension': return extension(node, depth);
      default: return false;
    }
  }

  function target(node: Data, depth: number): boolean {
    switch (node.kind) {
      case 'self': case 'selected': case 'modifierOwner': case 'modifierSource':
      case 'eventActor': case 'eventTarget': case 'eventTargets': case 'attacker': case 'eventAttacker': case 'hitTarget': case 'primary':
        return fields(node, 'kind');
      case 'entity': return fields(node, 'kind', 'id') && text(node.id);
      case 'allies': case 'enemies':
        return fields(node, 'kind', 'includeSelf') && (node.includeSelf === undefined || typeof node.includeSelf === 'boolean');
      case 'random': return fields(node, 'kind', 'from') && visit(node.from, depth, target);
      case 'union': return fields(node, 'kind', 'from') && denseArray(node.from) && node.from.every(item => visit(item, depth, target));
      case 'filter':
        return fields(node, 'kind', 'from', 'entityKind', 'modifier', 'stat') && visit(node.from, depth, target)
          && (node.entityKind === undefined || ['avatar', 'monster', 'battleEvent', 'servant'].some(kind => kind === node.entityKind))
          && (node.modifier === undefined || text(node.modifier))
          && (node.stat === undefined || (record(node.stat) && fields(node.stat, 'key', 'minimum')
            && stat(node.stat.key) && number(node.stat.minimum)));
      case 'order':
        return fields(node, 'kind', 'from', 'stat', 'descending') && visit(node.from, depth, target) && stat(node.stat)
          && (node.descending === undefined || typeof node.descending === 'boolean');
      case 'limit': return fields(node, 'kind', 'from', 'count') && visit(node.from, depth, target) && integer(node.count);
      case 'adjacent':
        return fields(node, 'kind', 'to', 'distance') && visit(node.to, depth, target) && (node.distance === undefined || integer(node.distance));
      case 'extension': return extension(node, depth);
      default: return false;
    }
  }

  function predicate(node: Data, depth: number): boolean {
    switch (node.kind) {
      case 'compare':
        return fields(node, 'kind', 'op', 'left', 'right', 'valueType')
          && ['eq', 'ne', 'lt', 'lte', 'gt', 'gte'].some(op => op === node.op)
          && node.valueType === 'number' && visit(node.left, depth, expression) && visit(node.right, depth, expression);
      case 'all': case 'any':
        return fields(node, 'kind', 'predicates') && denseArray(node.predicates) && node.predicates.length > 0
          && node.predicates.every(item => visit(item, depth, predicate));
      case 'not': return fields(node, 'kind', 'predicate') && visit(node.predicate, depth, predicate);
      default: return false;
    }
  }

  const domains = { target, expression, predicate };
  return visit(value, 0, domains[domain]) ? seen : undefined;
}

/** Validate serializable target bindings and their nested expression arguments. */
export function validTarget(value: unknown): value is Target { return targetSyntaxSize(value) !== undefined; }

export function targetSyntaxSize(value: unknown): number | undefined { return syntaxNodeCount(value, 'target'); }

export function validExpression(value: unknown): value is Expression { return syntaxNodeCount(value, 'expression') !== undefined; }

export function validPredicateFragment(value: unknown): value is Predicate { return syntaxNodeCount(value, 'predicate') !== undefined; }
