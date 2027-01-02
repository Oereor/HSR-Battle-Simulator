import { acheronDefinition } from './allies/acheron.js';
import { mortenaxBladeDefinition } from './allies/mortenax-blade.js';
import { lingshaDefinition } from './allies/lingsha.js';
import { dahliaDefinition } from './allies/dahlia.js';
import { fireflyDefinition } from './allies/firefly.js';
import { fugueDefinition } from './allies/fugue.js';
import { harmonyTrailblazerDefinition } from './allies/harmony-trailblazer.js';
import type { CharacterDefinition } from '../composition.js';
import type { ServantData } from '../scene-types.js';
import { archerDefinition } from './allies/archer.js';
import { cerydraDefinition } from './allies/cerydra.js';
import { castoriceDefinition } from './allies/castorice.js';
import { cyreneDefinition } from './allies/cyrene.js';
import { evernightDefinition } from './allies/evernight.js';
import { hyacineDefinition } from './allies/hyacine.js';
import { sparkleDefinition } from './allies/sparkle.js';
import { silverWolfLv999Definition } from './allies/silver-wolf-lv999.js';
import { sparxieDefinition } from './allies/sparxie.js';
import { pearlDefinition } from './allies/pearl.js';
import { aeonAhaDefinition } from './allies/aeon-aha.js';
import { remembranceTrailblazerDefinition } from './allies/remembrance-trailblazer.js';
import { seeleDefinition } from './allies/seele.js';
import { weltDefinition } from './allies/welt.js';
import { sundayDefinition } from './allies/sunday.js';
import { ruanMeiDefinition } from './allies/ruan-mei.js';
import { phainonDefinition } from './allies/phainon.js';
import { danHengPermansorTerraeDefinition } from './allies/dan-heng-permansor-terrae.js';

export function requireServant(servant: ServantData | undefined, owner: string): ServantData {
  if (!servant) throw new Error(`缺少忆灵数据 ${owner}`);
  return servant;
}

export const characterDefinitions: readonly CharacterDefinition[] = [
  phainonDefinition, danHengPermansorTerraeDefinition, sundayDefinition, ruanMeiDefinition,
  remembranceTrailblazerDefinition(8007), remembranceTrailblazerDefinition(8008), seeleDefinition, weltDefinition,
  acheronDefinition, mortenaxBladeDefinition, lingshaDefinition,
  dahliaDefinition, fireflyDefinition, fugueDefinition, harmonyTrailblazerDefinition,
  archerDefinition, sparkleDefinition, cerydraDefinition,
  hyacineDefinition, castoriceDefinition, evernightDefinition, cyreneDefinition,
  silverWolfLv999Definition, sparxieDefinition, pearlDefinition, aeonAhaDefinition,
];
