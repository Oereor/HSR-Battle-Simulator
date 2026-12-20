import table from '../../src/battle/data/player-skills.json' with { type: 'json' };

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
