import { entity, options } from './allies/shared.js';
import type { BattleView, EntityProfile, Listener, Step } from '../types.js';

export const punchline = 'moc/30149/punchline';

export interface MocAhaData {
  readonly eventId: number;
  readonly skillId: number;
  readonly level: number;
  readonly hp: number;
  readonly baseDamage: number;
  readonly damageRatio: number;
  readonly allyWeight: number;
  readonly enemyWeight: number;
  readonly allyDamage: number;
  readonly allyEnergy: number;
  readonly bounces: number;
}

const ahaId = 'aha';
const label = '要有笑声';
const fallbackSkill = 'fallback';

export function turbulenceOpening(aha: MocAhaData): readonly Step[] {
  return [
    { kind: 'fieldResource', key: punchline, amount: 0 },
    { kind: 'spawn', entity: {
      id: ahaId, profile: ahaId, name: '阿哈', slot: 1, level: aha.level, element: 'quantum',
      team: 'neutral', natural: false, selectable: false, occupiesAfterDeath: false,
      stats: { hp: { mode: 'total', effective: aha.hp } },
    } },
  ];
}

export function mocTurbulence(ultimatePunchline: number): readonly Listener[] {
  return [
    {
      kind: 'skillStarted', run(event, view) {
        const actor = event.actor ? entity(view, event.actor)?.definition : undefined;
        return event.category === 'ultimate' && actor?.team === 'ally'
          ? [{ kind: 'fieldResource', key: punchline, amount: ultimatePunchline, source: actor.id }]
          : [];
      },
    },
    {
      kind: 'cycleStarted', run: (_event, view) => !entity(view, ahaId)?.hp || options(view, 'enemy').length === 0
        ? [] : [{
          kind: 'enqueue', request: {
            actor: ahaId, kind: 'ability', skill: fallbackSkill, label, priority: 'reaction',
            exclusive: true, acrossWave: 'retain',
          },
        }],
    },
  ];
}

function grantHitEnergy(view: BattleView, target: string, amount: number): readonly Step[] {
  const targetEntity = entity(view, target)?.definition;
  const recipient = targetEntity?.hitEnergyToSummoner ? targetEntity.summoner : target;
  const receiver = recipient ? entity(view, recipient) : undefined;
  if (!recipient || !receiver?.hp || receiver.definition.energyMax === undefined) return [];
  const rate = receiver.definition.stats.sp_rate ? view.stat(recipient, 'sp_rate') : 0;
  return [{ kind: 'energy', entity: recipient, source: ahaId, amount: amount * (1 + rate) }];
}

function sideHit(aha: MocAhaData, bounce: number, ally: boolean, enemyDamage: number): Step {
  return {
    kind: 'attack', attack: {
      actor: ahaId, label, element: 'quantum', category: 'extra', damageKind: 'additional',
      ...(ally ? { trueDamage: true } : { elationDamage: true }),
      hits: [{
        targets: [],
        randomTarget: {
          label: `${label}·弹射 ${bounce + 1}·${ally ? '我方' : '敌方'}目标`,
          options: view => options(view, ally ? 'ally' : 'enemy'),
        },
        flat: ally ? aha.allyDamage : enemyDamage, crit: false,
        ...(ally ? { after: (view, target) => grantHitEnergy(view, target, aha.allyEnergy) } : {}),
      }],
    },
  };
}

export function mocTurbulenceProfiles(aha: MocAhaData, fixedPunchline: number): readonly EntityProfile[] {
  if (fixedPunchline !== 20) throw new Error('记忆紊流仅有固定计入 20 笑点的伤害系数已验证');
  // The observed 20-point fallback factor is pinned for this turbulence.
  const enemyDamage = aha.baseDamage * aha.damageRatio * 1.8;
  const allyChance = aha.allyWeight / (aha.allyWeight + aha.enemyWeight);
  return [{
    id: ahaId, skills: [{
      id: fallbackSkill, name: label, category: 'extra',
      plan: () => Array.from({ length: aha.bounces }, (_, index): Step => ({
        kind: 'chance', label: `${label}·弹射 ${index + 1}·阵营`,
        probability: () => allyChance,
        success: () => [sideHit(aha, index, true, enemyDamage)],
        failure: () => [sideHit(aha, index, false, enemyDamage)],
      })),
    }],
  }];
}
