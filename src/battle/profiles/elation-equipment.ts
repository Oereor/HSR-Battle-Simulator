import { compileEquipment } from './compile-equipment.js';
import declaration from './rules/elation-equipment.json' with { type: 'json' };
import elation from './rules/elation.json' with { type: 'json' };

export const { cones: elationCones, sets: elationSets } = compileEquipment(declaration, elation);
