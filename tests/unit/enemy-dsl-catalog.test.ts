import { describe, expect, it } from 'vitest';
import { bindEnemyWave, enemyRegistry, type EnemyOccurrence } from '../../src/battle/enemy-registry.js';
import { enemyCatalog } from '../../src/battle/profiles/enemy-catalog.js';
import { composeStage } from '../../src/battle/stage-battle.js';
import { stageCatalog } from '../../src/battle/stage-catalog.js';

const stages = stageCatalog.keys().map(key => {
  const result = stageCatalog.lookup(key);
  if (!result.ok) throw new Error('关卡目录缺少 ' + key.stageId);
  return result.value;
});
const occurrences = stages.flatMap(stage => stage.occurrences);
function data(id: number) {
  return occurrences.find(row => row.monsterId === id)!.data;
}

describe('敌方 DSL 装配目录', () => {
  it('覆盖所有关卡和仲裁变体的 31 个敌方 ID，关联目标均已注册', () => {
    const ids = enemyCatalog.ids();
    expect(ids).toHaveLength(31);
    expect(new Set(ids)).toEqual(new Set(occurrences.map(row => row.monsterId)));
    expect(enemyRegistry.has(-1)).toBe(false);
    for (const id of ids) {
      expect(enemyRegistry.has(id)).toBe(true);
      const row = enemyCatalog.get(id)!;
      expect(Object.isFrozen(row)).toBe(true);
      const summons = row.summons ?? [];
      expect(new Set(summons).size).toBe(summons.length);
      for (const target of summons) expect(enemyRegistry.has(target)).toBe(true);
      if (row.proxy) expect(enemyCatalog.get(row.proxy)?.factory).toBe('member');
      if (row.markPartner) expect(enemyCatalog.get(row.markPartner)?.markPartner).toBe(id);
    }
  });

  it.each(stages)('关卡 $stageId 每个实例和从属部件都绑定唯一 Profile', stage => {
    const { enemyProfiles } = composeStage(stage);
    const ids = new Set(enemyProfiles.map(profile => profile.id));
    expect(ids.size).toBe(enemyProfiles.length);
    for (const { wave, occurrenceId } of stage.occurrences)
      expect(ids.has(`stage-${stage.stageId}/wave-${wave}/profile/${encodeURIComponent(occurrenceId)}`)).toBe(true);
    expect(enemyProfiles.every(profile => !!profile.inputKey)).toBe(true);
  });

  it('变更关联会改变绑定身份，输入重排不改变身份', () => {
    const pair: EnemyOccurrence[] = [
      { id: 'a', slot: 1, data: data(402301001), relations: { summons: ['child'], markPartner: 'b' } },
      { id: 'b', slot: 2, data: data(402302001), relations: { markPartner: 'a' } },
      { id: 'child', data: data(402201001) },
    ];
    const keys = (rows: EnemyOccurrence[]) => bindEnemyWave(rows).profiles.map(profile => profile.inputKey);
    const separate = pair.map(row => ({ ...row, relations: row.id === 'a' ? { summons: ['child'] } : {} }));
    expect(keys(pair)).toEqual(keys(pair.toReversed()));
    expect(keys(pair)).not.toEqual(keys(separate));
  });

  it('拒绝单向印记、错误召唤模板、无主部件和缺少行动关联的代理', () => {
    const owner = { id: 'owner', slot: 1, data: data(402301001), relations: { summons: ['child'], markPartner: 'peer' } };
    const peer = { id: 'peer', slot: 2, data: data(402302001) };
    expect(() => bindEnemyWave([owner, peer, { id: 'child', data: data(402201001) }]))
      .toThrow(expect.objectContaining({ code: 'ENEMY_MARK_PARTNER', occurrence: 'owner' }));
    expect(() => bindEnemyWave([owner, peer, { id: 'child', data: data(4012010) }]))
      .toThrow(expect.objectContaining({ code: 'ENEMY_SUMMON', occurrence: 'owner' }));
    expect(() => bindEnemyWave([{ id: 'part', data: data(503203301) }]))
      .toThrow(expect.objectContaining({ code: 'ENEMY_RELATION', occurrence: 'part' }));
    expect(() => bindEnemyWave([
      { id: 'pool', slot: 3, data: data(4014020), relations: { proxy: 'proxy', summons: ['soul'] } },
      { id: 'proxy', slot: 3, data: data(4014012), relations: { hpOwner: 'pool' } },
      { id: 'soul', data: data(4012060) },
    ])).toThrow(expect.objectContaining({ code: 'ENEMY_HEARSE_LINK', occurrence: 'pool' }));
  });
});

it('六个辅助事件均随宿主装配，所有敌方技能都使用声明式决策接口', () => {
  const profiles = stages.flatMap(stage => composeStage(stage).enemyProfiles);
  const auxiliary = profiles.filter(p => !p.id.includes('/profile/'));
  expect(new Set(auxiliary.map(p => p.id.split('/').at(-1)))).toEqual(new Set([
    'fallen-spawn-event', 'fallen-break-event', 'pam-order', 'pam-helper', 'gluttony-assist', 'magician-assist',
  ]));
  for (const profile of profiles) {
    for (const skill of profile.skills) expect(skill.enemyAi).toBeUndefined();
  }
});
