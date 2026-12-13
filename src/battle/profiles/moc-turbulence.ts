import { inputFingerprint } from '../replay-identity.js';
import { entity, options } from './allies/shared.js';
import type { BattleView, EntityProfile, Listener, Step } from '../types.js';

export const punchline = 'moc/30149/punchline';

export interface MocAhaData {
  readonly eventId: number;
  readonly skillId: number;
  readonly level: number;
  readonly hp: number;
  readonly baseSpeed: number;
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
const naturalSkill = 'natural-fallback';

export function turbulenceOpening(aha: MocAhaData): readonly Step[] {
  return [
    { kind: 'fieldResource', key: punchline, amount: 0 },
    { kind: 'spawn', entity: {
      id: ahaId, profile: ahaId, name: '阿哈', slot: 1, level: aha.level, element: 'quantum',
      team: 'neutral', waveProgress: 'preserve', naturalActionResource: punchline, selectable: false, occupiesAfterDeath: false,
      stats: { hp: { mode: 'total', effective: aha.hp }, spd: { mode: 'total', effective: aha.baseSpeed } },
    } },
  ];
}

export function mocTurbulence(ultimatePunchline: number): readonly Listener[] {
  return [
    {
      kind: 'skillStarted', inputKey: inputFingerprint(ultimatePunchline), run(event, view) {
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

function sideHit(aha: MocAhaData, bounce: string, ally: boolean, enemyDamage: number): Step {
  return {
    kind: 'attack', attack: {
      actor: ahaId, label, element: 'quantum', category: 'extra', damageKind: 'additional',
      ...(ally ? { trueDamage: true } : { elationDamage: true }),
      hits: [{
        targets: [],
        randomTarget: {
          label: `${bounce}·${ally ? '我方' : '敌方'}目标`,
          options: view => options(view, ally ? 'ally' : 'enemy'),
        },
        flat: ally ? aha.allyDamage : enemyDamage, crit: false,
        ...(ally ? { after: (view, target) => grantHitEnergy(view, target, aha.allyEnergy) } : {}),
      }],
    },
  };
}

export function mocTurbulenceProfiles(aha: MocAhaData, fixedPunchline: number,
  naturalFactors: Readonly<Record<number, number>> = { 30: 2.02222 }, fixedFactor = 1.8): readonly EntityProfile[] {
  if (fixedPunchline !== 20) throw new Error('记忆紊流仅有固定计入 20 笑点的伤害系数已验证');
  // The observed 20-point fallback factor is pinned for this turbulence.
  aha = structuredClone(aha);
  naturalFactors = { ...naturalFactors };
  const allyChance = aha.allyWeight / (aha.allyWeight + aha.enemyWeight);
  function bounce(factor: number, title: string): Step[] {
    const enemyDamage = aha.baseDamage * aha.damageRatio * factor;
    return Array.from({ length: aha.bounces }, (_, index): Step => {
      const bounceLabel = `${title}·弹射 ${index + 1}`;
      return {
        kind: 'chance', label: `${bounceLabel}·阵营`, probability: () => allyChance,
        success: () => [sideHit(aha, bounceLabel, true, enemyDamage)],
        failure: () => [sideHit(aha, bounceLabel, false, enemyDamage)],
      };
    });
  }
  return [{
    id: ahaId, inputKey: inputFingerprint({ aha, fixedPunchline, naturalFactors, fixedFactor }), autoSelectSkill: true, skills: [{
      id: fallbackSkill, name: label, category: 'extra',
      plan: () => bounce(fixedFactor, label),
    }, {
      id: naturalSkill, name: label, category: 'skill',
      plan(view) {
        const balance = view.fieldResources?.[punchline] ?? 0;
        return [...bounce(naturalFactors[balance] ?? 1.8, '阿哈自然行动'),
          { kind: 'fieldResource', key: punchline, amount: -balance, source: ahaId }];
      },
    }],
  }];
}
