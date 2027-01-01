import type { EntityProfile, ProfileBehavior, Skill } from '../types.js';
import type { CompiledProfile, DslSkill } from './ast.js';
import { context } from './context.js';
import { select, test } from './evaluate.js';
import { located } from './diagnostics.js';
import { hooks } from './interpreter.js';
import { listeners } from './trigger.js';

function skillAdapter(compiled: CompiledProfile, skill: DslSkill): Skill {
  const { id, name, category, energyCost, insertOnly, targets, legal, pay, ability } = skill;
  const scope = (actor: string) => ({ ...context(compiled, actor, 'skills/' + id), skill: id, category });
  return {
    id, name, category, ...(energyCost !== undefined && { energyCost }), ...(insertOnly && { insertOnly }),
    ...(skill.random && { targetSelection: 'random' as const }),
    ...(legal !== undefined && { legal: (view, actor) => located(scope(actor).path + '/legal', () => test(legal, scope(actor), view)) }),
    ...(targets && { targets: (view, actor) =>
      located(scope(actor).path + '/targets', () => select({ kind: 'selectable', of: targets }, scope(actor), view)).map(id =>
        ({ id, label: view.entities.find(e => e.definition.id === id)!.definition.name })) }),
    abilityTargets: (_view, _actor, selected) => ({ ability, primary: selected ? [selected] : [] }),
    ...(pay && { pay: (view, actor) => hooks.immediate(pay, { ...scope(actor), path: scope(actor).path + '/pay' }, view) }),
    plan: (_view, actor, selected) => hooks.steps(compiled.profile.abilities[ability]!.tasks,
      { ...scope(actor), selected, path: scope(actor).path + '/abilities/' + ability }),
  };
}

export function createProfileBehavior(compiled: CompiledProfile): ProfileBehavior & { id: string; inputKey: string } {
  const { profile, inputKey } = compiled;
  return { id: profile.id, inputKey,
    listeners: owner => listeners(profile.triggers ?? [], context(compiled, owner, 'profile'), hooks) };
}

export function createEntityProfile(compiled: CompiledProfile): EntityProfile {
  return { ...createProfileBehavior(compiled), skills: compiled.profile.skills.map(skill => skillAdapter(compiled, skill)) };
}
