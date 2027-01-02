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
  technique?: string;
  attack?: string;
  trackEnergyOverflow?: boolean;
  observeTargets?: boolean;
}

/** Character catalog adapter. Every hook shares the same declaration and bindings. */
export function createRuleCharacter(rules: ReturnType<typeof compileRules>, variant?: number): CharacterDefinition {
  const spec = rules.run<CharacterSpec>('character', variant);
  const { avatarId, form, maxSupportedEidolon, openingRules, servant, profiles, entryParts, enter, passive,
    technique, attack, trackEnergyOverflow, observeTargets } = spec;
  const invalid = (field: string) => new DslError('validation', rules.profile.id + '.character', '角色定义无效 ' + field);
  if (!Number.isInteger(avatarId) || avatarId <= 0 || !Number.isInteger(form) ||
      !Number.isInteger(maxSupportedEidolon) || maxSupportedEidolon < 0 || maxSupportedEidolon > 6 ||
      (variant !== undefined && avatarId !== variant) ||
      (observeTargets !== undefined && typeof observeTargets !== 'boolean') ||
      (trackEnergyOverflow !== undefined && typeof trackEnergyOverflow !== 'boolean') ||
      typeof servant !== 'boolean' || !openingRules || typeof openingRules !== 'object' || Array.isArray(openingRules)) throw invalid('metadata');
  for (const name of [profiles, ...[entryParts, enter, passive, technique, attack].filter(n => n !== undefined)]) {
    if (typeof name !== 'string' || !Object.hasOwn(rules.profile.entries, name)) throw invalid(String(name));
  }
  return {
    avatarId, form, maxSupportedEidolon, openingRules,
    ...(observeTargets !== undefined && { observeTargets }),
    ...(trackEnergyOverflow !== undefined && { trackEnergyOverflow }),
    ...(technique && { technique: (...args) => rules.run(technique, ...args) }),
    ...(attack && { attack: (...args) => rules.run(attack, ...args) }),
    profiles(data, associated, worldLevel) {
      if (servant && !associated) throw new Error('缺少忆灵数据 ' + data.id);
      const inputKey = rules.bind(data, associated, worldLevel);
      const units = rules.run<EntityProfile[]>(profiles, data, associated, worldLevel);
      if (!Array.isArray(units) || !units.some(unit => unit.id === data.id)) throw invalid(profiles);
      return units.map(unit => {
        if (!unit.id || !Array.isArray(unit.skills) || unit.skills.some(s => !s.id || typeof s.plan !== 'function' ||
            (s.targetRuleId !== undefined && (!Number.isSafeInteger(s.targetRuleId) || s.targetRuleId < 1)) ||
            (s.holdWhenObserved !== undefined && typeof s.holdWhenObserved !== 'boolean')) ||
            new Set(unit.skills.map(s => s.id)).size !== unit.skills.length) throw invalid(unit.id);
        return { ...unit, inputKey };
      });
    },
    ...(entryParts && { entryParts: (...args) => rules.run(entryParts, ...args) }),
    ...(enter && { enter: (...args) => rules.run(enter, ...args) }),
    ...(passive && { passive: (...args) => rules.run(passive, ...args) }),
  };
}
