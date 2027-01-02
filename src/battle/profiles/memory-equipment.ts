import { compileEquipment } from './compile-equipment.js';
import declaration from './rules/memory-equipment.json' with { type: 'json' };

export const { cones: memoryCones, sets: memorySets } = compileEquipment(declaration);
