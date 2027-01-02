import { compileEquipment } from './compile-equipment.js';
import declaration from './rules/seele-equipment.json' with { type: 'json' };

export const { cones: phaseSixCones } = compileEquipment(declaration);
