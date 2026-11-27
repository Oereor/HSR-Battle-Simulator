import {
  AdapterError, expectArray, expectObject, expectString, type SourceNode, type SourceRef,
} from './adapter.js';
import { idMembership, integer, member, selectedInteger } from './parameter-source.js';

export interface ResolvedAbilityReference {
  readonly name: string;
  readonly reference: SourceRef;
  readonly definition: SourceRef;
}

export type AssociatedAbilityReference = ResolvedAbilityReference & { readonly status: 'resolved' }
  | {
    readonly name: string;
    readonly reference: SourceRef;
    readonly status: 'missing' | 'ambiguous';
    readonly candidates: readonly SourceRef[];
  };

interface SkillEntryLink {
  readonly skillId: number;
  readonly level: number;
  readonly triggerKey: string;
  readonly associated: readonly AssociatedAbilityReference[];
  readonly provenance: {
    readonly membership: SourceRef;
    readonly skillRow: SourceRef;
    readonly trigger: SourceRef;
    readonly entryRow: SourceRef;
  };
}

export type ResolvedSkillEntry = SkillEntryLink & (
  | { readonly kind: 'entry'; readonly entry: ResolvedAbilityReference; readonly prepare?: ResolvedAbilityReference }
  | { readonly kind: 'prepare-only'; readonly prepare: ResolvedAbilityReference }
);

function group<K>(table: Map<K, SourceNode[]>, key: K, row: SourceNode): void {
  const rows = table.get(key);
  if (rows) rows.push(row);
  else table.set(key, [row]);
}

function nonempty(node: SourceNode): string {
  const value = expectString(node);
  if (value.trim().length === 0) {
    throw new AdapterError({ code: 'invalid-shape', source: node.source, message: 'Expected a nonempty symbol' });
  }
  return value;
}

function unique(
  rows: readonly SourceNode[], reference: SourceRef, label: string, containers: readonly SourceRef[],
): SourceNode {
  if (rows.length !== 1) {
    throw new AdapterError({
      code: rows.length === 0 ? 'missing-symbol' : 'ambiguous-symbol',
      source: reference,
      message: (rows.length === 0 ? 'No candidate for ' : 'Multiple candidates for ') + label,
      related: rows.length === 0 ? containers : rows.map(row => row.source),
    });
  }
  return rows[0]!;
}

/** An explicit ability search scope; source order never resolves duplicate names. */
export class AbilitySourceScope {
  readonly #revision: string;
  readonly #names = new Map<string, SourceNode[]>();
  readonly #containers: readonly SourceRef[];

  constructor(documents: readonly SourceNode[]) {
    const first = documents[0];
    if (!first) throw new RangeError('At least one ability source document is required');
    this.#revision = first.source.revision;
    const containers = [];
    const seen = new Set<string>();
    for (const document of documents) {
      if (document.source.revision !== this.#revision) {
        throw new AdapterError({
          code: 'invalid-shape', source: document.source, message: 'Ability search scope must share one source revision',
          related: [first.source],
        });
      }
      const definitions = member(document, 'AbilityList');
      const identity = JSON.stringify([definitions.source.file, definitions.source.pointer]);
      if (seen.has(identity)) {
        throw new AdapterError({
          code: 'duplicate-symbol', source: definitions.source, message: 'Ability definition container supplied twice',
        });
      }
      seen.add(identity);
      containers.push({ ...definitions.source });
      for (const definition of expectArray(definitions)) {
        group(this.#names, nonempty(member(definition, 'Name')), definition);
      }
    }
    this.#containers = containers;
  }

  require(reference: SourceNode): ResolvedAbilityReference {
    const { name, rows } = this.#lookup(reference);
    const definition = unique(rows, reference.source, 'ability ' + name, this.#containers);
    return { name, reference: { ...reference.source }, definition: { ...definition.source } };
  }

  inspect(reference: SourceNode): AssociatedAbilityReference {
    const { name, rows } = this.#lookup(reference);
    if (rows.length === 1) {
      return { status: 'resolved', name, reference: { ...reference.source }, definition: { ...rows[0]!.source } };
    }
    return {
      status: rows.length ? 'ambiguous' : 'missing',
      name, reference: { ...reference.source }, candidates: rows.map(row => ({ ...row.source })),
    };
  }

  #lookup(reference: SourceNode) {
    if (reference.source.revision !== this.#revision) {
      throw new AdapterError({
        code: 'invalid-shape', source: reference.source, message: 'Ability reference and its search scope have different revisions',
        related: this.#containers,
      });
    }
    const name = nonempty(reference);
    return { name, rows: this.#names.get(name) ?? [] };
  }
}

/** Joins an explicitly selected owner skill row to entry and preparation declarations. */
export class SkillEntryIndex {
  readonly #input: SourceRef;
  readonly #rows = new Map<string, SourceNode[]>();

  constructor(source: SourceNode) {
    this.#input = { ...source.source };
    for (const row of expectArray(source)) {
      const id = integer(member(row, 'SkillID'), 1);
      const level = integer(member(row, 'Level'), 1);
      group(this.#rows, `${id}:${level}`, row);
    }
  }

  resolve(
    owner: SourceNode, character: SourceNode, abilities: AbilitySourceScope,
    selection: { readonly skillId: number; readonly level: number },
  ): ResolvedSkillEntry {
    const { skillId, level } = selection;
    selectedInteger(skillId, owner.source, 'skill ID');
    selectedInteger(level, owner.source, 'skill level');
    const ownerPath = member(owner, 'JsonPath');
    if (expectString(ownerPath) !== character.source.file || character.source.pointer !== '') {
      throw new AdapterError({
        code: 'invalid-shape', source: character.source, message: 'Expected the owner character configuration root',
        related: [ownerPath.source],
      });
    }
    if (owner.source.revision !== this.#input.revision || character.source.revision !== this.#input.revision) {
      throw new AdapterError({
        code: 'invalid-shape', source: character.source, message: 'Owner, character and skill table must share a revision',
        related: [owner.source, this.#input],
      });
    }

    const membership = idMembership(owner, 'SkillList').get(skillId);
    if (!membership) {
      throw new AdapterError({
        code: 'missing-symbol', source: member(owner, 'SkillList').source, message: 'Selected skill is outside owner membership',
      });
    }
    const row = unique(this.#rows.get(`${skillId}:${level}`) ?? [], membership.source, 'selected skill ID and level',
      [this.#input]);
    const trigger = member(row, 'SkillTriggerKey');
    const triggerKey = expectString(trigger);
    if (triggerKey.trim().length === 0) {
      throw new AdapterError({
        code: 'unsupported-field', source: trigger.source, message: 'Empty trigger cannot select a character entry by exact name',
      });
    }

    const entries = member(character, 'SkillList');
    const entryRow = unique(expectArray(entries).filter(entry => nonempty(member(entry, 'Name')) === triggerKey),
      trigger.source, 'character entry for trigger ' + triggerKey, [entries.source]);
    const fields = expectObject(entryRow);
    const entry = Object.hasOwn(fields, 'EntryAbility') ? abilities.require(member(entryRow, 'EntryAbility')) : undefined;
    const prepare = Object.hasOwn(fields, 'PrepareAbility') ? abilities.require(member(entryRow, 'PrepareAbility')) : undefined;
    if (!entry && !prepare) {
      throw new AdapterError({
        code: 'missing-symbol', source: entryRow.source, message: 'Character skill declares neither entry nor preparation',
      });
    }
    const link: SkillEntryLink = {
      skillId, level, triggerKey,
      associated: this.#associated(character, triggerKey, abilities),
      provenance: {
        membership: { ...membership.source }, skillRow: { ...row.source }, trigger: { ...trigger.source },
        entryRow: { ...entryRow.source },
      },
    };
    if (entry) return { ...link, kind: 'entry', entry, ...(prepare ? { prepare } : {}) };
    return { ...link, kind: 'prepare-only', prepare: prepare! };
  }

  #associated(character: SourceNode, triggerKey: string, abilities: AbilitySourceScope): AssociatedAbilityReference[] {
    if (!Object.hasOwn(expectObject(character), 'SkillAbilityList')) return [];
    return expectArray(member(character, 'SkillAbilityList'))
      .filter(group => nonempty(member(group, 'Skill')) === triggerKey)
      .flatMap(group => expectArray(member(group, 'AbilityList')).map(reference => abilities.inspect(reference)));
  }
}
