import { energyGain } from '../energy.js';
import { elationLevelBase } from '../../damage/break-levels.js';
import { inputFingerprint } from '../replay-identity.js';
import { entity, options } from './queries.js';
import type { BattleView, EntityProfile, Listener, Step } from '../types.js';

import { punchline } from './elation.js';
export { punchline };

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
  return energyGain(view, { origin: 'hit', source: ahaId, affected: target, amount, scaling: 'base' });
}

function sideHit(aha: MocAhaData, bounce: string, ally: boolean, points: number): Step {
  return {
    kind: 'attack', attack: {
      actor: ahaId, label, element: 'quantum', category: 'extra', damageKind: 'additional',
      ...(ally ? { trueDamage: true } : {}),
      hits: [{
        targets: [],
        randomTarget: {
          label: `${bounce}·${ally ? '我方' : '敌方'}目标`,
          options: view => options(view, ally ? 'ally' : 'enemy'),
        },
        crit: false,
        ...(ally ? { flat: aha.allyDamage, after: (view, target) => grantHitEnergy(view, target, aha.allyEnergy) }
          : { elation: { skillMultiplier: aha.damageRatio, effectivePunchline: points } }),
      }],
    },
  };
}

export function mocTurbulenceProfiles(aha: MocAhaData, fixedPunchline: number, host?: EntityProfile): readonly EntityProfile[] {
  if (!Number.isFinite(fixedPunchline) || fixedPunchline < 0) throw new Error('固定笑点必须为非负有限数');
  if (elationLevelBase(aha.level) !== aha.baseDamage) throw new Error('阿哈等级与锁定欢愉基础值不一致');
  aha = structuredClone(aha);
  const allyChance = aha.allyWeight / (aha.allyWeight + aha.enemyWeight);
  function bounce(points: number, natural: boolean): Step[] {
    const title = natural ? '阿哈自然行动' : label;
    return Array.from({ length: aha.bounces }, (_, index): Step => {
      const bounceLabel = `${title}·弹射 ${index + 1}`;
      return {
        kind: 'chance', label: `${bounceLabel}·阵营`, probability: () => allyChance,
        success: () => [sideHit(aha, bounceLabel, true, points)],
        failure: () => [sideHit(aha, bounceLabel, false, points)],
      };
    });
  }
  const field: EntityProfile = {
    id: ahaId, inputKey: inputFingerprint({ aha, fixedPunchline }), autoSelectSkill: true, skills: [{
      id: fallbackSkill, name: label, category: 'extra',
      plan: () => bounce(fixedPunchline, false),
    }, {
      id: naturalSkill, name: label, category: 'skill',
      plan(view) {
        const balance = view.fieldResources?.[punchline] ?? 0;
        return [...bounce(balance, true),
          { kind: 'fieldResource', key: punchline, amount: -balance, source: ahaId }];
      },
    }],
  };
  if (!host) return [field];
  const performance = host.skills.find(skill => skill.id === 'instant');
  if (host.id !== ahaId || !performance) throw new Error('30149 的共享宿主缺少欢愉行动');
  return [{
    ...host, inputKey: inputFingerprint([field.inputKey, host.inputKey]),
    skills: [
      ...host.skills.map(skill => ({ ...skill, insertOnly: true })),
      { ...field.skills[0]!, insertOnly: true },
      { ...performance, id: naturalSkill, plan(view, actor) {
        const balance = view.fieldResources?.[punchline] ?? 0;
        // The field and the performance use one punchline balance. The performance settles it.
        return [...bounce(balance, true), { kind: 'compute', run: current => performance.plan(current, actor) }];
      } },
    ],
  }];
}
