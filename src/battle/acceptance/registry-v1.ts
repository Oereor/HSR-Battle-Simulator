import { ProfileRegistry } from '../composition.js';
import { characterDefinitions } from '../profiles/character-definitions.js';
import { verifyPresetV1 } from './verify-preset-v1.js';

export const presetRegistryV1 = new ProfileRegistry(characterDefinitions, verifyPresetV1);
