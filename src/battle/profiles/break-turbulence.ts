import { inputFingerprint } from '../replay-identity.js';
import type { EnemyData } from '../scene-types.js';
import type { BattleView, EntityProfile, Listener, Step } from '../types.js';
import { entity, need, options } from './queries.js';

interface Turbulence {
  readonly id: number;
  readonly battleEventId: number;
  readonly ability: string;
  readonly params: readonly number[];
}

const label = '记忆紊流';
export const turbulenceCount = 'moc/30150/attacks';
const count = (view: BattleView) => view.fieldResources?.[turbulenceCount] ?? 0;

export function createBreakTurbulence(data: Turbulence, enemies: readonly Pick<EnemyData, 'id' | 'rank' | 'level'>[],
  host?: EntityProfile): {
  profile: EntityProfile; opening: readonly Step[]; listeners: readonly Listener[];
} {
  if (data.id !== 3030150 || data.battleEventId !== 30150 || data.ability !== 'BattleEventAbility_Challenge_Month_50') {
    throw new Error('漆黑残响记忆紊流配置不一致');
  }
  const field = host?.id ?? 'moc/30150';
  const parameter = (index: number) => need(data.params[index], `30150/P${index + 1}`);
  const boost = parameter(0);
  const increment = parameter(1);
  const maximum = parameter(2);
  if (![increment, maximum].every(value => Number.isSafeInteger(value) && value > 0)) {
    throw new Error('记忆紊流攻击段数参数无效');
  }
  const ratios = new Map<string, number>();
  for (const { id, rank } of enemies) {
    const ratio = parameter(({ Minion: 3, MinionLv2: 3, Elite: 4, LittleBoss: 5, BigBoss: 5 })[rank]);
    if (ratios.has(id) && ratios.get(id) !== ratio) throw new Error(`记忆紊流敌方模板冲突 ${id}`);
    ratios.set(id, ratio);
  }
  const opening: Step[] = [
    { kind: 'fieldResource', key: turbulenceCount, amount: 0 },
    { kind: 'spawn', entity: {
      id: field, profile: field, name: label, team: 'neutral', level: need(enemies[0]?.level, '30150/level'),
      slot: 1, natural: false, selectable: false, occupiesFormation: false,
      stats: { hp: { mode: 'total', effective: 90 }, spd: { mode: 'total', effective: 100 } },
    } },
  ];
  function strike(index: number, total: number): Step {
    return {
      kind: 'choose', input: 'random', label: `${label}·第 ${index + 1} 段`,
      options: view => options(view, 'enemy'), onEmpty: () => [],
      select(target, view) {
        const profile = entity(view, target)!.definition.profile;
        const ratio = need(ratios.get(profile), `30150/敌人阶级/${profile}`);
        const flat = view.stat(target, 'hp', 'white') * ratio;
        return [{ kind: 'attack', attack: {
          actor: field, category: 'extra', element: 'physical', label, trueDamage: true, damageKind: 'additional',
          completion: index + 1 === total ? 'chainEnd' : 'action', hits: [{ targets: [target], flat, crit: false }],
        } }];
      },
    };
  }
  const profile = {
    id: field, inputKey: inputFingerprint({ data, ratios: [...ratios] }),
    hit({ attack, hit }, view) {
      if (attack.category !== 'basic' || attack.trueDamage || hit.elation || attack.damageKind === 'dot' ||
          attack.damageKind === 'additional' || entity(view, attack.actor)?.definition.team !== 'ally') return {};
      return { boosts: boost };
    },
    skillUse: [{ id: turbulenceCount, after(view, use) {
      if ((use.gameplayType ?? use.category) !== 'basic' || entity(view, use.actor)?.definition.team !== 'ally') return [];
      const amount = Math.min(increment, maximum - count(view));
      return amount > 0 ? [{ kind: 'fieldResource', key: turbulenceCount, amount, source: use.actor }] : [];
    } }],
    skills: [{
      id: 'cycle', name: label, category: 'extra',
      plan(view) {
        const total = count(view);
        return [...Array.from({ length: total }, (_, i) => strike(i, total)),
          { kind: 'fieldResource', key: turbulenceCount, amount: -total, source: field }];
      },
    }],
  } satisfies EntityProfile;
  const listeners: Listener[] = [{
    kind: 'cycleStarted', run: (_event, view) => count(view) > 0 && options(view, 'enemy').length > 0
      ? [{ kind: 'enqueue', request: {
        actor: field, kind: 'ability', skill: 'cycle', label, priority: 'reaction', exclusive: true,
      } }] : [],
  }];
  if (!host) return { profile, opening, listeners };
  const { skills, hit, skillUse } = profile;
  return { listeners, opening: opening.slice(0, 1), profile: {
    ...host, inputKey: inputFingerprint([host.inputKey, profile.inputKey]),
    behaviors: [...(host.behaviors ?? []), { id: 'moc/30150', hit, skillUse }],
    skills: [...host.skills, ...skills.map(skill => ({ ...skill, insertOnly: true }))],
  } };
}
