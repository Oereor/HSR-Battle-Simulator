/// <reference types="vite/client" />
import type { Element, EntityState } from '../battle/types.js';
import { skillGameId } from './catalog.js';
import art from './art.generated.json' with { type: 'json' };

function lookup<T>(entries: Readonly<Record<string, T>>, key: string | number): T | undefined {
  return Object.hasOwn(entries, key) ? entries[key] : undefined;
}

// URLs only ever come from the checked-in manifest, including for externally supplied profiles.
function url(path: string | undefined) {
  return path ? import.meta.env.BASE_URL + 'art/' + path : undefined;
}

export function portrait(entity: EntityState, figure = false): string | undefined {
  const { team, profile, avatarId } = entity.definition;
  if (team === 'enemy') {
    // The registered multistage enemies keep one profile/template across phases.
    const monster = lookup(art.enemies, profile);
    return url(figure ? monster?.figure ?? monster?.icon : monster?.icon ?? monster?.figure);
  }
  if (avatarId !== undefined) return url(lookup(art.avatars, avatarId));
  return url(lookup(art.symbols, profile));
}

export function skillIcon(entity: EntityState, skill: string): string | undefined {
  if (entity.definition.team !== 'ally') return undefined;
  return url(lookup(art.skills, skillGameId(entity, skill) ?? skill));
}

export function elementIcon(element: Element): string | undefined {
  return url(lookup(art.elements, element));
}

export function pathIcon(path: string): string | undefined {
  return url(lookup(art.paths, path));
}

// StarRailRes 4.7 has no exact Inlevel/BuffIcon sprites. Only use an attribute
// when the upstream icon or the projection establishes an unambiguous meaning.
const statusProperties: Record<string, string> = {
  IconBuffAttackUp: 'atk', IconBuffAttackUpElement: 'all_dmg', IconDeBuffDefenceDown: 'def',
  IconBuffSpeedUp: 'spd', IconBuffHPBoost: 'hp', IconBuffCriticalDamage: 'crit_dmg',
  IconBuffCritical: 'crit_rate', IconBuffSPRatioUp: 'sp_rate',
};

export function effectIcon(iconPath: string | undefined, stat?: string): string | undefined {
  const exact = iconPath && lookup<string>(art.statuses, iconPath);
  if (exact) return url(exact);
  const name = iconPath?.split('/').pop()?.replace(/\.png$/, '');
  const property = stat ?? (name && lookup(statusProperties, name));
  return property ? url(lookup(art.properties, property)) : undefined;
}

export function openingArt(avatar: number, technique?: number) {
  return { avatar: url(lookup(art.avatars, avatar)), icon: technique ? url(lookup(art.skills, technique)) : undefined };
}
