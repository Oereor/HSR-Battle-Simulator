import {
  AdapterError, expectArray, expectNumber, expectObject, expectString, type Json, type SourceNode, type SourceRef,
} from './adapter.js';

export interface ParameterBinding {
  readonly value: number;
  readonly hash: number;
  readonly triggerKey: string;
  readonly index: number;
  readonly provenance: {
    readonly ownerMembership: SourceRef;
    readonly declaration: SourceRef;
    readonly row: SourceRef;
    readonly value: SourceRef;
  };
}

function child(node: SourceNode, key: string, value: Json): SourceNode {
  return { source: { ...node.source, pointer: node.source.pointer + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1') }, value };
}

export function member(node: SourceNode, key: string): SourceNode {
  const object = expectObject(node);
  if (!Object.hasOwn(object, key)) {
    throw new AdapterError({ code: 'invalid-shape', source: child(node, key, null).source, message: 'Missing field ' + key });
  }
  return child(node, key, object[key]!);
}

function exactFields(node: SourceNode, allowed: readonly string[]): void {
  for (const [key, value] of Object.entries(expectObject(node))) {
    if (!allowed.includes(key)) {
      throw new AdapterError({ code: 'unsupported-field', source: child(node, key, value).source, message: 'Unexpected field ' + key });
    }
  }
}

export function integer(node: SourceNode, minimum: number): number {
  const value = expectNumber(node);
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new AdapterError({ code: 'invalid-shape', source: node.source, message: 'Expected a safe integer of at least ' + minimum });
  }
  return value;
}

export function readParameterDeclaration(owner: SourceNode, declaration: SourceNode, table: SourceRef,
  expected: 'SkillParam' | 'SkillRank' | 'SkillTreeParam') {
  if (owner.source.revision !== table.revision || declaration.source.revision !== table.revision) {
    throw new AdapterError({
      code: 'invalid-shape', source: declaration.source, message: 'Parameter sources must share a revision',
      related: [owner.source, table],
    });
  }
  const ownerPath = member(owner, 'JsonPath');
  if (expectString(ownerPath) !== declaration.source.file) {
    throw new AdapterError({
      code: 'invalid-shape', source: declaration.source, message: 'Parameter declaration is outside the owner configuration',
      related: [ownerPath.source],
    });
  }
  const hashMatch = /^\/DynamicValues\/Floats\/(0|-?[1-9][0-9]*)$/.exec(declaration.source.pointer);
  const hash = hashMatch?.[0] === declaration.source.pointer ? Number(hashMatch[1]) : NaN;
  if (!Number.isSafeInteger(hash)) {
    throw new AdapterError({
      code: 'invalid-shape', source: declaration.source, message: 'Expected a character Floats declaration with a canonical integer hash',
    });
  }
  exactFields(declaration, ['ReadInfo']);
  const info = member(declaration, 'ReadInfo');
  const type = member(info, 'Type');
  if (type.value !== expected) {
    throw new AdapterError({ code: 'unsupported-type', source: type.source, message: 'Expected a ' + expected + ' declaration' });
  }
  exactFields(info, ['Type', 'TriggerKey', 'Index']);
  const trigger = member(info, 'TriggerKey');
  const triggerKey = expectString(trigger);
  if (!triggerKey.trim()) throw new AdapterError({ code: 'invalid-shape', source: trigger.source, message: 'Expected a nonempty trigger key' });
  const indexNode = member(info, 'Index');
  const index = integer(indexNode, 0);

  return { hash, trigger, triggerKey, indexNode, index };
}

export function idMembership(owner: SourceNode, field: string): Map<number, SourceNode> {
  const membership = new Map<number, SourceNode>();
  for (const entry of expectArray(member(owner, field))) {
    const id = integer(entry, 1);
    const first = membership.get(id);
    if (first) {
      throw new AdapterError({
        code: 'duplicate-symbol', source: entry.source, message: 'Duplicate ID in owner membership', related: [first.source],
      });
    }
    membership.set(id, entry);
  }
  return membership;
}

export function selectedInteger(value: number, at: SourceRef, label: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
  throw new AdapterError({ code: 'invalid-shape', source: at, message: 'Select a positive ' + label + ' explicitly' });
  }
}

export function singleParameterRow(rows: readonly SourceNode[], at: SourceRef, description: string, related: readonly SourceRef[]): SourceNode {
  if (rows.length !== 1) {
  throw new AdapterError({
    code: rows.length ? 'ambiguous-parameter' : 'missing-parameter',
    source: at,
    message: (rows.length ? 'Multiple rows match ' : 'No row matches ') + description,
    related: rows.length ? rows.map(row => row.source) : related,
  });
  }
  return rows[0]!;
}

export function bindParameter(
  row: SourceNode, field: string, slot: ReturnType<typeof readParameterDeclaration>,
  declaration: SourceNode, membership: SourceRef,
): ParameterBinding {
  const list = member(row, field);
  const parameter = expectArray(list)[slot.index];
  if (!parameter) {
    throw new AdapterError({
      code: 'missing-parameter', source: slot.indexNode.source, message: 'Selected parameter index is outside ' + field, related: [list.source],
    });
  }
  exactFields(parameter, ['Value']);
  const sourceValue = member(parameter, 'Value');
  return {
    value: expectNumber(sourceValue), hash: slot.hash, triggerKey: slot.triggerKey, index: slot.index,
    provenance: {
      ownerMembership: { ...membership }, declaration: { ...declaration.source },
      row: { ...row.source }, value: { ...sourceValue.source },
    },
  };
}
