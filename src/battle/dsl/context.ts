import type { Fact, Modifier, SkillCategory } from '../types.js';
import type { CompiledProfile, DslBindings } from './ast.js';

export interface Context {
  compiled: CompiledProfile;
  self: string;
  selected?: string | undefined;
  candidate?: string;
  event?: Fact;
  modifier?: Modifier;
  category?: SkillCategory;
  skill?: string;
  locals: DslBindings;
  params: DslBindings;
  path: string;
}
export function context(compiled: CompiledProfile, self: string, path: string): Context {
  return { compiled, self, path: compiled.profile.id + '/' + path, locals: {}, params: {} };
}
export function identity(profile: string, key: string): string {
  return 'dsl:' + JSON.stringify([profile, key]);
}
