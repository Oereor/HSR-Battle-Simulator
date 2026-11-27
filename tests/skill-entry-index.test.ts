import { describe, expect, it } from 'vitest';
import { AbilitySourceScope, AdapterError, SkillEntryIndex, SourceDocument } from '../src/index.js';

const source = (file: string, value: unknown, revision = 'v1') =>
  SourceDocument.parse(file, revision, JSON.stringify(value)).at();
const owner = (ids: number[] = [1, 2], revision = 'v1') => source('owners.json', { JsonPath: 'config.json', SkillList: ids }, revision);
const character = (SkillList: unknown[], SkillAbilityList?: unknown[]) => source('config.json', {
  SkillList, ...(SkillAbilityList ? { SkillAbilityList } : {}),
});
const definitions = (file: string, names: string[], revision = 'v1') =>
  source(file, { AbilityList: names.map(Name => ({ Name, Tasks: ['opaque by design'] })) }, revision);
const row = (SkillID: number, Level: number, SkillTriggerKey: string) => ({ SkillID, Level, SkillTriggerKey });
const index = (...rows: unknown[]) => new SkillEntryIndex(source('skills.json', rows));
const selected = { skillId: 1, level: 1 };
const scope = new AbilitySourceScope([definitions('owned.json', ['action']), definitions('shared.json', ['ready'])]);

function diag(run: () => unknown) {
  try {
    run();
  } catch (cause) {
    if (cause instanceof AdapterError) return cause.diagnostic;
    throw cause;
  }
  throw new Error('Expected source diagnostic');
}

describe('selected skill and ability source links', () => {
  it('resolves by explicit ID, level and exact trigger rather than table or member order', () => {
    const entries = character([
      { Name: 'Other', EntryAbility: 'ready' },
      { Name: 'Main', EntryAbility: 'action', PrepareAbility: 'ready' },
    ], [{ Skill: 'Main', AbilityList: ['camera', 'ready', 'action'] }]);
    const master = index(row(2, 1, 'Other'), row(1, 2, 'Main'), row(1, 1, 'Main'));
    const result = master.resolve(owner(), entries, scope, selected);
    expect(result).toMatchObject({
      skillId: 1, level: 1, triggerKey: 'Main', kind: 'entry',
      entry: { name: 'action', reference: { pointer: '/SkillList/1/EntryAbility' }, definition: { file: 'owned.json', pointer: '/AbilityList/0' } },
      prepare: { name: 'ready', reference: { pointer: '/SkillList/1/PrepareAbility' }, definition: { file: 'shared.json', pointer: '/AbilityList/0' } },
      associated: [
        { status: 'missing', name: 'camera', reference: { pointer: '/SkillAbilityList/0/AbilityList/0' }, candidates: [] },
        { status: 'resolved', name: 'ready' },
        { status: 'resolved', name: 'action' },
      ],
      provenance: {
        membership: { pointer: '/SkillList/0' }, skillRow: { pointer: '/2' }, trigger: { pointer: '/2/SkillTriggerKey' },
        entryRow: { pointer: '/SkillList/1' },
      },
    });
    const secondLevel = master.resolve(owner(), entries, scope, { skillId: 1, level: 2 });
    expect(secondLevel).toMatchObject({
      level: 2, provenance: { skillRow: { pointer: '/1' } }, entry: { definition: { file: 'owned.json' } },
    });
  });

  it('retains preparation-only form even if another associated definition exists', () => {
    const entries = character([{ Name: 'Warmup', PrepareAbility: 'ready' }],
      [{ Skill: 'Warmup', AbilityList: ['action'] }]);
    const link = index(row(1, 1, 'Warmup')).resolve(owner(), entries, scope, selected);
    expect(link).toMatchObject({ kind: 'prepare-only', prepare: { name: 'ready' }, associated: [{ status: 'resolved', name: 'action' }] });
    expect(Object.hasOwn(link, 'entry')).toBe(false);
  });

  it('keeps empty and missing entries explicit instead of substituting an associated symbol', () => {
    const entries = character([{ Name: 'Passive', EntryAbility: 'action' }]);
    expect(diag(() => index(row(1, 1, '')).resolve(owner(), entries, scope, selected))).toMatchObject({
      code: 'unsupported-field', source: { pointer: '/0/SkillTriggerKey' },
    });
    expect(diag(() => index(row(1, 1, 'Passive')).resolve(owner(), character([{ Name: 'Passive' }]), scope, selected))).toMatchObject({
      code: 'missing-symbol', source: { pointer: '/SkillList/0' },
    });
    expect(diag(() => index(row(1, 1, 'passive')).resolve(owner(), entries, scope, selected))).toMatchObject({
      code: 'missing-symbol', source: { pointer: '/0/SkillTriggerKey' },
    });
  });

  it('rejects out-of-owner skill, unavailable level and duplicate selected identities', () => {
    const entries = character([{ Name: 'Main', EntryAbility: 'action' }]);
    expect(diag(() => index(row(3, 1, 'Main')).resolve(owner(), entries, scope, { skillId: 3, level: 1 }))).toMatchObject({
      code: 'missing-symbol', source: { file: 'owners.json', pointer: '/SkillList' },
    });
    expect(diag(() => index(row(1, 2, 'Main')).resolve(owner(), entries, scope, selected))).toMatchObject({
      code: 'missing-symbol', source: { file: 'owners.json', pointer: '/SkillList/0' },
    });
    expect(diag(() => index(row(1, 1, 'Main'), row(1, 1, 'Other')).resolve(owner(), entries, scope, selected))).toMatchObject({
      code: 'ambiguous-symbol', related: [{ pointer: '/0' }, { pointer: '/1' }],
    });
  });

  it('reports every candidate for repeated character and entry definitions', () => {
    const entries = character([{ Name: 'Main', EntryAbility: 'action' }, { Name: 'Main', EntryAbility: 'ready' }]);
    const master = index(row(1, 1, 'Main'));
    expect(diag(() => master.resolve(owner(), entries, scope, selected))).toMatchObject({
      code: 'ambiguous-symbol', source: { pointer: '/0/SkillTriggerKey' },
      related: [{ file: 'config.json', pointer: '/SkillList/0' }, { file: 'config.json', pointer: '/SkillList/1' }],
    });
    const dup = new AbilitySourceScope([definitions('a.json', ['action']), definitions('b.json', ['action'])]);
    expect(diag(() => master.resolve(owner(), character([{ Name: 'Main', EntryAbility: 'action' }]), dup, selected))).toMatchObject({
      code: 'ambiguous-symbol', source: { pointer: '/SkillList/0/EntryAbility' },
      related: [{ file: 'a.json' }, { file: 'b.json' }],
    });
  });

  it('does not fail a valid entry on unbound or ambiguous informational associations', () => {
    const entries = character([{ Name: 'Main', EntryAbility: 'action' }],
      [{ Skill: 'Main', AbilityList: ['duplicate', 'other'] }]);
    const dup = new AbilitySourceScope([definitions('a.json', ['action', 'duplicate']), definitions('b.json', ['duplicate'])]);
    expect(index(row(1, 1, 'Main')).resolve(owner(), entries, dup, selected).associated).toMatchObject([
      { status: 'ambiguous', candidates: [{ file: 'a.json' }, { file: 'b.json' }] },
      { status: 'missing', candidates: [] },
    ]);
  });

  it('isolates character roots and revision-specific search scopes', () => {
    const master = index(row(1, 1, 'Main'));
    const entries = character([{ Name: 'Main', EntryAbility: 'action' }]);
    expect(diag(() => master.resolve(owner([1], 'elsewhere'), entries, scope, selected))).toMatchObject({
      code: 'invalid-shape', source: { file: 'config.json' },
    });
    expect(diag(() => master.resolve(owner(), source('other.json', { SkillList: [] }), scope, selected))).toMatchObject({
      code: 'invalid-shape', source: { file: 'other.json' }, related: [{ file: 'owners.json', pointer: '/JsonPath' }],
    });
    const other = new AbilitySourceScope([definitions('a.json', ['action'], 'other')]);
    expect(diag(() => master.resolve(owner(), entries, other, selected))).toMatchObject({
      code: 'invalid-shape', source: { pointer: '/SkillList/0/EntryAbility' }, related: [{ file: 'a.json', revision: 'other' }],
    });
  });
});
