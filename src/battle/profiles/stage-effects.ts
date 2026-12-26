import type { EnemyData } from '../scene-types.js';
import type { StageEffectConfig, StageProfile } from '../stage-catalog.js';
import type { EntityProfile } from '../types.js';
import { composeArbitrationEffects } from './arbitration-effects.js';
import { createBreakTurbulence } from './break-turbulence.js';
import { mocTurbulence, mocTurbulenceProfiles, turbulenceOpening } from './moc-turbulence.js';
import type { PlayerField } from './player-catalog.js';

type EnvironmentFactory = (config: StageProfile['environment'], enemies: readonly EnemyData[], host?: EntityProfile) => PlayerField;

const environmentProfiles = new Map<string, EnvironmentFactory>([
  ['BattleEventAbility_Challenge_Month_50', ({ eventId, buffId, ability, params }, enemies, host) => {
    const field = createBreakTurbulence({ id: buffId, battleEventId: eventId, ability, params }, enemies, host);
    return { profiles: [field.profile], listeners: field.listeners, opening: field.opening };
  }],
  ['BattleEventAbility_Challenge_Month_49', ({ params, aha }, _enemies, host) => {
    const [ultimatePunchline, fixedPunchline] = params;
    if (ultimatePunchline === undefined || fixedPunchline === undefined || !aha) throw new Error('30149 紊流参数缺失');
    return { profiles: mocTurbulenceProfiles(aha, fixedPunchline, host),
      listeners: mocTurbulence(ultimatePunchline), opening: turbulenceOpening(aha), providesAhaSpawn: true };
  }],
  ['BattleEventAbility_ChallengePeakBattle_CountDown', (_config, _enemies, host) =>
    ({ profiles: host ? [host] : [], listeners: [], opening: [] })],
]);

export function composeStageEffects(stage: StageProfile, enemies: readonly EnemyData[], host?: EntityProfile,
  quadrant?: StageEffectConfig): PlayerField {
  const factory = environmentProfiles.get(stage.environment.ability);
  if (!factory) throw new Error('尚未实现该关卡的环境事件 ' + stage.environment.ability);
  const field = factory(stage.environment, enemies, host);
  const effects = composeArbitrationEffects([...(stage.effects ?? []), ...(quadrant ? [quadrant] : [])], stage.rage);
  return { ...field, listeners: [...field.listeners, ...effects.listeners ?? []],
    opening: [...field.opening, ...effects.opening ?? []],
    ...(effects.entry?.length ? { entry: [...field.entry ?? [], ...effects.entry] } : {}) };
}
