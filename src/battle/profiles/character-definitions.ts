import { acheronDefinition } from './allies/acheron.js';
import { mortenaxBladeDefinition } from './allies/mortenax-blade.js';
import { lingshaProfiles, lingshaPassive, lingshaOpening } from './allies/lingsha.js';
import { dahliaDefinition } from './allies/dahlia.js';
import { fireflyDefinition } from './allies/firefly.js';
import { fugueDefinition } from './allies/fugue.js';
import { harmonyTrailblazerDefinition } from './allies/harmony-trailblazer.js';
import type { CharacterDefinition } from '../composition.js';
import type { ServantData } from '../scene-types.js';
import { archerOpening, archerPassive, archerProfile } from './allies/archer.js';
import { cerydraOpening, cerydraPassive, cerydraProfile } from './allies/cerydra.js';
import { castoriceEntry, castoriceEntryParts, castoriceProfiles, castoriceTechnique } from './allies/castorice.js';
import { cyrenePassive, cyreneProfiles, cyreneTechnique } from './allies/cyrene.js';
import { evernightEntryParts, evernightProfiles, evernightTechnique } from './allies/evernight.js';
import { hyacineOpening, hyacinePassive, hyacineProfiles } from './allies/hyacine.js';
import { sparkleOpening, sparklePassive, sparkleProfile } from './allies/sparkle.js';
import { silverWolf, silverPassive, silverTechnique } from './allies/silver-wolf-lv999.js';
import { sparxieOpening, sparxieProfile } from './allies/sparxie.js';
import { pearlProfile, pearlTechnique } from './allies/pearl.js';
import { aeonAhaProfile, aeonTechnique } from './allies/aeon-aha.js';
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
  acheronDefinition, mortenaxBladeDefinition,
  { openingRules: {}, avatarId: 1222, form: 0, maxSupportedEidolon: 6, profiles: lingshaProfiles,
    passive: lingshaPassive, technique: lingshaOpening },
  dahliaDefinition, fireflyDefinition, fugueDefinition, harmonyTrailblazerDefinition,
  { openingRules: { initiates: true }, avatarId: 1015, form: 0, maxSupportedEidolon: 6, profiles: data => [archerProfile(data)],
    passive: archerPassive, technique: archerOpening },
  { openingRules: {}, avatarId: 1306, form: 1, maxSupportedEidolon: 6, profiles: data => [sparkleProfile(data)],
    passive: sparklePassive, technique: sparkleOpening },
  { openingRules: { target: 'party', afterAttack: true }, avatarId: 1412, form: 0, maxSupportedEidolon: 6, profiles: data => [cerydraProfile(data)],
    passive: data => [cerydraPassive(data)],
    technique(data, _servant, target) {
      if (!target) throw new Error('先手优势需要场景指定合法目标');
      return [cerydraOpening(data, target)];
    } },
  { openingRules: {}, avatarId: 1409, form: 0, maxSupportedEidolon: 6, profiles: (data, servant) => hyacineProfiles(data, requireServant(servant, data.id)),
    entryParts: (choice, data) => choice.kind === 'technique'
      ? [{ phase: 'enter', priority: -80, steps: hyacineOpening(data) }] : undefined,
    passive: hyacinePassive },
  { openingRules: { fieldAttack: true, requiresAttack: true }, avatarId: 1407, form: 0, maxSupportedEidolon: 6,
    profiles: (data, servant, worldLevel) => castoriceProfiles(data, requireServant(servant, data.id), worldLevel),
    enter: (data, servant, worldLevel) => castoriceEntry(data, requireServant(servant, data.id), false, worldLevel),
    entryParts(choice, data, servant, worldLevel) {
      if (choice.kind === 'technique') return [{ phase: 'start', steps: castoriceTechnique(data) }];
      if (choice.kind === 'attack') return castoriceEntryParts(data, requireServant(servant, data.id), true, worldLevel);
      return undefined;
    } },
  { openingRules: {}, avatarId: 1413, form: 0, maxSupportedEidolon: 6, profiles: (data, servant) => evernightProfiles(data, requireServant(servant, data.id)),
    entryParts(choice, data, servant) {
      if (choice.kind === 'passive') return evernightEntryParts(data, requireServant(servant, data.id));
      if (choice.kind === 'technique') return [{ phase: 'enter', priority: -80, steps: evernightTechnique(data) }];
      return undefined;
    } },
  { openingRules: { exclusiveGroup: 'field' }, avatarId: 1415, form: 0, maxSupportedEidolon: 6, profiles: (data, servant) => cyreneProfiles(data, requireServant(servant, data.id)),
    entryParts: (choice, data) => choice.kind === 'technique'
      ? [{ phase: 'enter', priority: -80, steps: cyreneTechnique(data) }] : undefined,
    passive: (data, servant) => cyrenePassive(data, requireServant(servant, data.id)) },
  { openingRules: { fieldAttack: true }, avatarId: 1506, form: 0, maxSupportedEidolon: 6, profiles: data => [silverWolf(data)],
    passive: silverPassive, technique: silverTechnique, attack: () => [] },
  { openingRules: {}, avatarId: 1501, form: 0, maxSupportedEidolon: 6, profiles: data => [sparxieProfile(data)],
    technique: sparxieOpening },
  { openingRules: { target: 'party' }, avatarId: 1503, form: 0, maxSupportedEidolon: 6,
    profiles: data => [pearlProfile(data)], technique: (data, _servant, target) => pearlTechnique(data, target) },
  { openingRules: { exclusiveGroup: 'field' }, avatarId: 1511, form: 0, maxSupportedEidolon: 6,
    profiles: data => [aeonAhaProfile(data)], technique: aeonTechnique },
];
