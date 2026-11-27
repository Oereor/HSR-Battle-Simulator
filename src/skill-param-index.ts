import { expectArray, expectString, type SourceNode, type SourceRef } from './adapter.js';
import {
  bindParameter, idMembership, integer, member, readParameterDeclaration, selectedInteger, singleParameterRow, type ParameterBinding,
} from './parameter-source.js';

export interface SkillParamBinding extends ParameterBinding {
  readonly skillId: number;
  readonly level: number;
}

interface SkillRow {
  readonly id: number;
  readonly node: SourceNode;
}

/** A source-level join for explicitly scoped SkillParam declarations and an explicit skill level. */
export class SkillParamIndex {
  private readonly rowsByLevel = new Map<number, Map<string, SkillRow[]>>();
  private readonly input: SourceRef;

  constructor(source: SourceNode) {
    this.input = { ...source.source };
    for (const node of expectArray(source)) {
      const id = integer(member(node, 'SkillID'), 1);
      const level = integer(member(node, 'Level'), 1);
      const trigger = expectString(member(node, 'SkillTriggerKey'));
      let entries = this.rowsByLevel.get(level);
      if (!entries) this.rowsByLevel.set(level, entries = new Map());
      const matches = entries.get(trigger);
      if (matches) matches.push({ id, node });
      else entries.set(trigger, [{ id, node }]);
    }
  }

  resolve(owner: SourceNode, declaration: SourceNode, level: number): SkillParamBinding {
    selectedInteger(level, declaration.source, 'skill level');
    const slot = readParameterDeclaration(owner, declaration, this.input, 'SkillParam');
    const membership = idMembership(owner, 'SkillList');
    const matches = (this.rowsByLevel.get(level)?.get(slot.triggerKey) ?? []).filter(row => membership.has(row.id));
    const node = singleParameterRow(matches.map(row => row.node), slot.trigger.source, 'the selected owner skill trigger and level',
      [owner.source, this.input]);
    const row = matches.find(candidate => candidate.node === node)!;
    return { ...bindParameter(node, 'ParamList', slot, declaration, membership.get(row.id)!.source), skillId: row.id, level };
  }
}
