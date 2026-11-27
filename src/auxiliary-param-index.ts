import { AdapterError, expectArray, expectString, type SourceNode, type SourceRef } from './adapter.js';
import {
  bindParameter, idMembership, integer, member, readParameterDeclaration, selectedInteger, singleParameterRow, type ParameterBinding,
} from './parameter-source.js';

export interface SkillRankBinding extends ParameterBinding {
  readonly rankId: number;
  readonly rank: number;
}

export interface SkillTreeBinding extends ParameterBinding {
  readonly pointId: number;
  readonly level: number;
}

function pushRow<K>(rows: Map<K, SourceNode[]>, key: K, row: SourceNode): void {
  const entry = rows.get(key);
  if (entry) entry.push(row);
  else rows.set(key, [row]);
}

// Independently cross-checked against Trigger.Hash for the pinned RankNN rows.
function candidateRankHash(label: string): number {
  let even = 5381;
  let odd = 5381;
  for (let i = 0; i < label.length; i++) {
    if (i % 2 === 0) even = Math.imul(even, 33) ^ label.charCodeAt(i);
    else odd = Math.imul(odd, 33) ^ label.charCodeAt(i);
  }
  return (even + Math.imul(odd, 1566083941)) | 0;
}

/** Resolves a declared rank parameter from an explicitly selected owner rank row. */
export class SkillRankParamIndex {
  private readonly input: SourceRef;
  private readonly rows = new Map<number, SourceNode[]>();

  constructor(input: SourceNode) {
    this.input = { ...input.source };
    for (const row of expectArray(input)) {
      pushRow(this.rows, integer(member(row, 'RankID'), 1), row);
    }
  }

  resolve(owner: SourceNode, declaration: SourceNode, rankId: number): SkillRankBinding {
    selectedInteger(rankId, declaration.source, 'rank ID');
    const slot = readParameterDeclaration(owner, declaration, this.input, 'SkillRank');
    const memberRank = idMembership(owner, 'RankIDList').get(rankId);
    if (!memberRank) {
      throw new AdapterError({
        code: 'missing-parameter', source: slot.trigger.source, message: 'Selected rank ID does not belong to the owner',
        related: [member(owner, 'RankIDList').source],
      });
    }
    const row = singleParameterRow(this.rows.get(rankId) ?? [], slot.trigger.source, 'the selected owner rank ID',
      [memberRank.source, this.input]);
    const level = member(row, 'Rank');
    const rank = integer(level, 1);
    // The label relation is the candidate observed in the source audit. Selection itself is supplied by the caller.
    const label = 'Rank' + String(rank).padStart(2, '0');
    if (label !== slot.triggerKey) {
      throw new AdapterError({
        code: 'missing-parameter', source: slot.trigger.source, message: 'Selected rank row does not match the RankNN label',
        related: [level.source],
      });
    }
    const hash = member(member(row, 'Trigger'), 'Hash');
    if (hash.value !== candidateRankHash(label)) {
      throw new AdapterError({
        code: 'invalid-shape', source: hash.source, message: 'Rank trigger hash does not match the candidate RankNN label',
        related: [slot.trigger.source, level.source],
      });
    }
    return { ...bindParameter(row, 'Param', slot, declaration, memberRank.source), rankId, rank };
  }
}

/** Resolves a declared point parameter from an explicitly selected point ID and level. */
export class SkillTreeParamIndex {
  private readonly input: SourceRef;
  private readonly rows = new Map<string, SourceNode[]>();

  constructor(input: SourceNode) {
    this.input = { ...input.source };
    for (const row of expectArray(input)) {
      const ownerId = integer(member(row, 'AvatarID'), 1);
      const pointId = integer(member(row, 'PointID'), 1);
      const level = integer(member(row, 'Level'), 1);
      pushRow(this.rows, `${ownerId}:${pointId}:${level}`, row);
    }
  }

  resolve(owner: SourceNode, declaration: SourceNode, selection: { readonly pointId: number; readonly level: number }): SkillTreeBinding {
    const { pointId, level } = selection;
    selectedInteger(pointId, declaration.source, 'point ID');
    selectedInteger(level, declaration.source, 'point level');
    const slot = readParameterDeclaration(owner, declaration, this.input, 'SkillTreeParam');
    const ownerId = member(owner, 'AvatarID');
    const rows = this.rows.get(`${integer(ownerId, 1)}:${pointId}:${level}`) ?? [];
    const row = singleParameterRow(rows, slot.trigger.source, 'the selected owner point and level', [ownerId.source, this.input]);
    const trigger = member(row, 'PointTriggerKey');
    if (expectString(trigger) !== slot.triggerKey) {
      throw new AdapterError({
        code: 'missing-parameter', source: slot.trigger.source, message: 'Selected point row has a different trigger key',
        related: [trigger.source],
      });
    }
    return { ...bindParameter(row, 'ParamList', slot, declaration, ownerId.source), pointId, level };
  }
}
