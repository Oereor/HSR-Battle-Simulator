import { compileEquipment } from './compile-equipment.js';
import declaration from './rules/break-equipment.json' with { type: 'json' };

export const { cones: breakCones, sets: breakSets } = compileEquipment(declaration);
