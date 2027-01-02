import type { EntityProfile, Skill } from '../types.js';
import elation from '../profiles/rules/elation.json' with { type: 'json' };
import shared from '../profiles/rules/enemies/common.json' with { type: 'json' };
import { DslError } from './diagnostics.js';
import { compileRules } from './rules.js';

const common = {
  ...shared,
  constants: { ...shared.constants, punchline: elation.constants.punchline },
  templates: { ...shared.templates, pointsFor: elation.templates.pointsFor },
};

/** Bind the same immutable inputs to the owner, every generation and auxiliary event. */
export function createRuleEnemy(declaration: unknown) {
  const rules = compileRules(declaration, common);
  function binding(entry: string, inputs: unknown[]) {
    const args = structuredClone(inputs);
    const inputKey = rules.bind(entry, args);
    const path = rules.profile.id + '.' + entry;
    const attach = (profile: EntityProfile) => {
      if (!profile?.id || !Array.isArray(profile.skills)) throw new DslError('validation', path, '敌方行为缺少身份或技能列表');
      return { ...profile, skills: profile.skills.map((skill: Skill) => bindSkill(skill, path)), inputKey };
    };
    return { attach, read: <T>() => rules.run<T>(entry, ...args) };
  }
  return {
    run: rules.run,
    profile(entry: string, ...inputs: unknown[]) {
      const { read, attach } = binding(entry, inputs);
      return attach(read<EntityProfile>());
    },
    profiles(entry: string, ...inputs: unknown[]) {
      const { read, attach } = binding(entry, inputs);
      return read<EntityProfile[]>().map(attach);
    },
    encounter<T extends { profiles: EntityProfile[] }>(entry: string, ...inputs: unknown[]): T {
      const { read, attach } = binding(entry, inputs);
      const wave = read<T>();
      return { ...wave, profiles: wave.profiles.map(attach) };
    },
  };
}

function bindSkill(skill: Skill, path: string): Skill {
  const { ai, legal, plan } = skill;
  const invalid = () => new DslError('validation', path, '敌方技能或决策无效 ' + skill.id);
  if (!skill.id || typeof plan !== 'function' || skill.enemyAi !== undefined) throw invalid();
  if (ai === undefined) return skill;
  if (typeof ai?.when !== 'function' ||
      (ai.priority !== undefined && !Number.isFinite(ai.priority)) ||
      (ai.required !== undefined && typeof ai.required !== 'boolean') ||
      Object.keys(ai).some(k => !['when', 'priority', 'required', 'transition'].includes(k))) throw invalid();
  const { transition } = ai;
  if (transition !== undefined && (typeof transition?.key !== 'string' || !transition.key.trim() ||
      typeof transition.next !== 'function')) throw invalid();
  return {
    ...skill,
    ...(ai.required && { legal: (view, actor) => (!legal || legal(view, actor)) && ai.when(view, actor) }),
    ...(transition && {
      plan(view, actor, target, compound) {
        const amount = transition.next(view, actor);
        if (!Number.isFinite(amount)) throw invalid();
        return [{ kind: 'counter', entity: actor, key: transition.key, amount, set: true },
          ...plan(view, actor, target, compound)];
      },
    }),
  };
}
