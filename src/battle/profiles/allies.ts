import type { WaveOneData } from '../scene-types.js';
import type { EntityProfile, Step } from '../types.js';
import { archerOpening, archerProfile } from './allies/archer.js';
import { cerydraOpening, cerydraProfile, train } from './allies/cerydra.js';
import { hyacineOpening, hyacineProfiles } from './allies/hyacine.js';
import { sparkleOpening, sparkleProfile } from './allies/sparkle.js';
import { pointLimitAura, trace } from './allies/shared.js';

function lineUp(data: WaveOneData) {
  const archer = data.players.find(row => row.avatarId === 1015);
  const sparkle = data.players.find(row => row.avatarId === 1306);
  const cerydra = data.players.find(row => row.avatarId === 1412);
  const hyacine = data.players.find(row => row.avatarId === 1409);
  if (!archer || !sparkle || !cerydra || !hyacine) throw new Error('Missing first-wave player build');
  if (archer.eidolon !== 1 || sparkle.eidolon !== 0 || sparkle.form !== 1 ||
      cerydra.eidolon !== 0 || hyacine.eidolon !== 2) throw new Error('Unsupported first-wave player form or rank');
  return { archer, sparkle, cerydra, hyacine };
}

export function createAllyProfiles(data: WaveOneData): readonly EntityProfile[] {
  const { archer, sparkle, cerydra, hyacine } = lineUp(data);
  return [
    archerProfile(archer, cerydra), sparkleProfile(sparkle, cerydra), cerydraProfile(cerydra),
    ...hyacineProfiles(hyacine, data.servant, cerydra),
  ];
}

export function createOpening(data: WaveOneData, hyacineTechnique = true): readonly Step[] {
  const { archer, sparkle, cerydra, hyacine } = lineUp(data);
  return [
    { kind: 'compute', run: view => [{ kind: 'batch', effects: pointLimitAura(view, archer.id, '投影魔术',
      trace(archer, '1015101', 0)) }] },
    { kind: 'call', label: '花火·不可靠叙事者', steps: sparkleOpening(sparkle) },
    { kind: 'call', label: '刻律德菈·入场装备与行迹', steps: [cerydraOpening(cerydra, sparkle, archer.id)] },
    { kind: 'call', label: '风堇·天气正好，万物可爱！', steps: hyacineOpening(hyacine, hyacineTechnique) },
    { kind: 'call', label: 'Archer·千里眼', steps: archerOpening(archer) },
    { kind: 'call', label: '刻律德菈·先手优势', steps: [
      { kind: 'compute', run: view => train(view, cerydra, archer.id, false) },
    ] },
  ];
}
