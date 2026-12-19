import { bindEnemyWave, type EnemyOccurrence } from './enemy-registry.js';
import { createBreakTurbulence } from './profiles/break-turbulence.js';
import { gluttony, gluttonySupport } from './profiles/gluttony.js';
import { mocTurbulence, mocTurbulenceProfiles, turbulenceOpening } from './profiles/moc-turbulence.js';
import type { PlayerScene } from './profiles/player-catalog.js';
import type { StageProfile } from './stage-catalog.js';
import type { BattleWave } from './types.js';

interface ActivityLevels {
  readonly invasionLevel?: 1 | 2 | 3;
  readonly supportLevel?: 1 | 2 | 3;
}

type StageBattle = Pick<PlayerScene, 'enemies' | 'enemyProfiles' | 'fieldOpening' | 'nextWaves'
  | 'fieldListeners' | 'elationBaseSpeed' | 'composeField'>;

export function composeStage(stage: StageProfile, activity?: ActivityLevels): StageBattle {
  const waves = stage.waves.map((initial, index) => {
    const members = stage.occurrences.filter(occurrence => occurrence.wave === index + 1);
    for (const position of initial) {
      const member = members.find(occurrence => occurrence.occurrenceId === position.occurrenceId);
      if (!member || member.monsterId !== position.monsterId || member.slot !== position.slot) {
        throw new Error('关卡初始敌方实例引用或站位无效');
      }
    }
    const occurrences: EnemyOccurrence[] = members.map(member => {
      const id = member.occurrenceId;
      const descendants = members.filter(related => related.summonerOccurrenceId === id);
      const proxy = descendants.find(related => related.hpOwnerOccurrenceId === id);
      const summons = descendants.filter(related => related !== proxy).map(related => related.occurrenceId);
      const follower = member.actionFollower;
      return { id, data: member.data, ...(member.slot === undefined ? {} : { slot: member.slot }),
        relations: {
          ...(summons.length ? { summons } : {}),
          ...(proxy ? { proxy: proxy.occurrenceId } : {}),
          ...(member.hpOwnerOccurrenceId ? { hpOwner: member.hpOwnerOccurrenceId } : {}),
          ...(member.markPartnerOccurrenceId ? { markPartner: member.markPartnerOccurrenceId } : {}),
          ...(follower ? { actionFollower: { entity: follower.occurrenceId, interval: follower.interval } } : {}),
        },
      };
    });
    return bindEnemyWave(occurrences, {
      namespace: `stage-${stage.stageId}/wave-${index + 1}`, enemyCapacity: stage.capacity,
      ...(stage.fallenSummonEventSpeed === undefined ? {} : { fallenSummonEventSpeed: stage.fallenSummonEventSpeed }),
      ...(stage.pamEvents === undefined ? {} : { pamEvents: stage.pamEvents }),
    });
  });
  const first = waves[0];
  if (!first) throw new Error('关卡未定义初始波次');
  const activityDefaults = stage.activityDefaults;
  const activitySupport = activityDefaults ? gluttonySupport(activity?.supportLevel ?? activityDefaults.supportLevel) : undefined;
  const nextWaves = waves.slice(1).map(({ entities, opening }): BattleWave => {
    if (!activityDefaults) return { entities, opening };
    const boss = entities.find(entity => entity.slot === 1 && entity.team === 'enemy' && entity.occupiesFormation !== false);
    if (!boss) throw new Error('入侵环境缺少帕姆王实例');
    return { entities, opening: [...opening, { kind: 'modifier',
      modifier: gluttony(boss.id, activity?.invasionLevel ?? activityDefaults.invasionLevel) }] };
  });
  const enemies = waves.flatMap(wave => wave.enemyData);
  const { eventId, buffId, ability, params, aha } = stage.environment;
  return {
    enemies: first.entities,
    enemyProfiles: waves.flatMap(wave => wave.profiles),
    fieldOpening: first.opening,
    nextWaves,
    ...(activitySupport ? { fieldListeners: [activitySupport.listener] } : {}),
    ...(activityDefaults ? { elationBaseSpeed: activityDefaults.elationBaseSpeed } : {}),
    composeField(host) {
      if (eventId === 30150) {
        const field = createBreakTurbulence({ id: buffId, battleEventId: eventId, ability, params }, enemies, host);
        return { profiles: [field.profile], listeners: field.listeners, opening: field.opening };
      }
      if (eventId === 30149) {
        const [ultimatePunchline, fixedPunchline] = params;
        if (ultimatePunchline === undefined || fixedPunchline === undefined || !aha) throw new Error('30149 紊流参数缺失');
        return { profiles: mocTurbulenceProfiles(aha, fixedPunchline, host),
          listeners: mocTurbulence(ultimatePunchline), opening: turbulenceOpening(aha), providesAhaSpawn: true };
      }
      throw new Error('尚未实现该关卡的环境事件 ' + eventId);
    },
  };
}
