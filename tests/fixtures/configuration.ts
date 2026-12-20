import table from '../../src/battle/data/player-skills.json' with { type: 'json' };
import type { BattleConfiguration } from '../../src/battle/assemble.js';

/** Encode checked-in public test builds as a local Enka input, without account data. */
export function enkaFromParty({ party, worldLevel }: Pick<BattleConfiguration, 'party' | 'worldLevel'>) {
  return { detailInfo: { worldLevel, avatarDetailList: party.map(({ build }) => ({
    avatarId: build.avatarId,
    enhancedId: build.form,
    level: build.level,
    promotion: build.promotion,
    rank: build.eidolon,
    exRankList: [...build.exRankIds],
    skillTreeList: build.traces.map(trace => ({ pointId: Number(trace.pointId), level: trace.rawLevel })),
    ...(build.lightCone ? { equipment: { tid: build.lightCone.id, level: build.lightCone.level,
      promotion: build.lightCone.promotion, rank: build.lightCone.rank } } : {}),
    relicList: build.relics.map(relic => ({ tid: Number(relic.tid), type: relic.type, level: relic.level,
      mainAffixId: relic.mainAffixId, subAffixList: relic.subAffixes.map(affix => ({ ...affix })) })),
  })) } };
}

/** Independent bare E0 builds with level-one skills, derived only from the locked public table. */
export function syntheticEnka(...avatars: number[]) {
  const forms = table.forms as Record<string, { skills: { point?: string }[]; servant?: { skills: { point?: string }[] } }>;
  return { uid: 'SYNTHETIC-ACCOUNT-MARKER', detailInfo: { worldLevel: 6, avatarDetailList: avatars.map(avatarId => {
    const form = avatarId === 1306 ? 1 : 0;
    const definition = forms[`${avatarId}/${form}`]!;
    const points = new Set([...definition.skills, ...definition.servant?.skills ?? []].flatMap(s => s.point ? [s.point] : []));
    return { avatarId, enhancedId: form, level: 76, promotion: 6, rank: 0,
      skillTreeList: [...points].map(pointId => ({ pointId: Number(pointId), level: 1 })), relicList: [] };
  }) } };
}
