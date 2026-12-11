import { ProfileRegistry } from '../composition.js';
import type { ServantData } from '../scene-types.js';
import { archerOpening, archerPassive, archerProfile } from './allies/archer.js';
import { cerydraOpening, cerydraPassive, cerydraProfile } from './allies/cerydra.js';
import { castoriceEntry, castoriceProfiles, castoriceTechnique } from './allies/castorice.js';
import { cyrenePassive, cyreneProfiles, cyreneTechnique } from './allies/cyrene.js';
import { evernightPassive, evernightProfiles, evernightTechnique } from './allies/evernight.js';
import { hyacineOpening, hyacinePassive, hyacineProfiles } from './allies/hyacine.js';
import { sparkleOpening, sparklePassive, sparkleProfile } from './allies/sparkle.js';

export function requireServant(servant: ServantData | undefined, owner: string): ServantData {
  if (!servant) throw new Error(`缺少忆灵数据 ${owner}`);
  return servant;
}

export const profileRegistry = new ProfileRegistry([
  { avatarId: 1015, form: 0, maxSupportedEidolon: 1, profiles: data => [archerProfile(data)],
    passive: archerPassive, technique: archerOpening },
  { avatarId: 1306, form: 1, maxSupportedEidolon: 0, profiles: data => [sparkleProfile(data)],
    passive: sparklePassive, technique: sparkleOpening },
  { avatarId: 1412, form: 0, maxSupportedEidolon: 0, profiles: data => [cerydraProfile(data)],
    passive: data => [cerydraPassive(data)],
    technique(data, _servant, target) {
      if (!target) throw new Error('先手优势需要场景指定合法目标');
      return [cerydraOpening(data, target)];
    } },
  { avatarId: 1409, form: 0, maxSupportedEidolon: 2, profiles: (data, servant) => hyacineProfiles(data, requireServant(servant, data.id)),
    passive: hyacinePassive, technique: hyacineOpening },
  { avatarId: 1407, form: 0, maxSupportedEidolon: 0, profiles: (data, servant) => castoriceProfiles(data, requireServant(servant, data.id)),
    enter: (data, servant) => castoriceEntry(data, requireServant(servant, data.id), false),
    technique: castoriceTechnique, attack: (data, servant) => castoriceEntry(data, requireServant(servant, data.id), true) },
  { avatarId: 1413, form: 0, maxSupportedEidolon: 2, profiles: (data, servant) => evernightProfiles(data, requireServant(servant, data.id)),
    passive: (data, servant) => evernightPassive(data, requireServant(servant, data.id)), technique: evernightTechnique },
  { avatarId: 1415, form: 0, maxSupportedEidolon: 0, profiles: (data, servant) => cyreneProfiles(data, requireServant(servant, data.id)),
    passive: (data, servant) => cyrenePassive(data, requireServant(servant, data.id)), technique: cyreneTechnique },
]);
