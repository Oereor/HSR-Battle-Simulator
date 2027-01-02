import { compileRules } from '../dsl/rules.js';
import type { LightConeData } from '../scene-types.js';
import type { EquipmentBehavior } from './equipment.js';

type Factory<T> = (owner: string, binding: T) => EquipmentBehavior;
type ConeId<K> = K extends `${infer N extends number}` ? N : never;
type SetKey<K> = Extract<K, `${number}/${number}`>;

export function compileEquipment<K extends string>(declaration: { entries: Record<K, string> }, library?: unknown) {
  const rules = compileRules(declaration, library);
  function factory<T>(key: string): Factory<T> {
    return (owner, binding) => ({
      ...rules.run<EquipmentBehavior>(key, owner, binding), inputKey: rules.bind(key, owner, binding),
    });
  }
  const entries = Object.keys(declaration.entries);
  const cones = Object.fromEntries(entries.filter(key => !key.includes('/'))
    .map(key => [key, factory<LightConeData>(key)])) as Record<ConeId<K>, Factory<LightConeData>>;
  const sets = Object.fromEntries(entries.filter(key => key.includes('/'))
    .map(key => [key, factory<readonly number[]>(key)])) as Record<SetKey<K>, Factory<readonly number[]>>;
  return { cones, sets };
}
