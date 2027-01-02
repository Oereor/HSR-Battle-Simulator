import { compileEquipment } from './compile-equipment.js';
import declaration from './rules/phase-six-four-equipment.json' with { type: 'json' };

export const { cones: phaseSixFourCones } = compileEquipment(declaration);
