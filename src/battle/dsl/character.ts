import type { CharacterDefinition } from '../composition.js';
import type { EntityProfile } from '../types.js';
import { DslError } from './diagnostics.js';
import type { compileRules } from './rules.js';

interface CharacterSpec {
  avatarId: number;
  form: number;
  maxSupportedEidolon: number;
  openingRules: NonNullable<CharacterDefinition['openingRules']>;
  servant: boolean;
  profiles: string;
  entryParts?: string;
  enter?: string;
  passive?: string;
}

/** Character catalog adapter. Every hook shares the same declaration and bindings. */
export function createRuleCharacter(rules: ReturnType<typeof compileRules>): CharacterDefinition {
  const spec = rules.run<CharacterSpec>('character');
  const { avatarId, form, maxSupportedEidolon, openingRules, servant, profiles, entryParts, enter, passive } = spec;
  const invalid = (field: string) => new DslError('validation', rules.profile.id + '.character', '角色定义无效 ' + field);
  if (!Number.isInteger(avatarId) || avatarId <= 0 || !Number.isInteger(form) ||
      !Number.isInteger(maxSupportedEidolon) || maxSupportedEidolon < 0 || maxSupportedEidolon > 6 ||
      typeof servant !== 'boolean' || !openingRules || typeof openingRules !== 'object') throw invalid('metadata');
  for (const name of [profiles, ...[entryParts, enter, passive].filter(n => n !== undefined)]) {
    if (typeof name !== 'string' || !Object.hasOwn(rules.profile.entries, name)) throw invalid(String(name));
  }
  return {
    avatarId, form, maxSupportedEidolon, openingRules,
    profiles(data, associated, worldLevel) {
      if (servant && !associated) throw new Error('缺少忆灵数据 ' + data.id);
      const inputKey = rules.bind(data, associated, worldLevel);
      const units = rules.run<EntityProfile[]>(profiles, data, associated, worldLevel);
      if (!Array.isArray(units) || !units.some(unit => unit.id === data.id)) throw invalid(profiles);
      return units.map(unit => {
        if (!unit.id || !Array.isArray(unit.skills) || unit.skills.some(s => !s.id || typeof s.plan !== 'function') ||
            new Set(unit.skills.map(s => s.id)).size !== unit.skills.length) throw invalid(unit.id);
        return { ...unit, inputKey };
      });
    },
    ...(entryParts && { entryParts: (...args) => rules.run(entryParts, ...args) }),
    ...(enter && { enter: (...args) => rules.run(enter, ...args) }),
    ...(passive && { passive: (...args) => rules.run(passive, ...args) }),
  };
}
