import { compileRules } from '../dsl/rules.js';
import type { LightConeData } from '../scene-types.js';
import type { EquipmentBehavior } from './equipment.js';
import declaration from './rules/memory-equipment.json' with { type: 'json' };

const rules = compileRules(declaration);
function factory<T>(key: string) {
  return (owner: string, binding: T): EquipmentBehavior => ({
    ...rules.run<EquipmentBehavior>(key, owner, binding), inputKey: rules.bind(key, owner, binding),
  });
}
const entries = Object.keys(declaration.entries);
export const memoryCones = Object.fromEntries(entries.filter(key => !key.includes('/'))
  .map(key => [key, factory<LightConeData>(key)]));
export const memorySets = Object.fromEntries(entries.filter(key => key.includes('/'))
  .map(key => [key, factory<readonly number[]>(key)]));

