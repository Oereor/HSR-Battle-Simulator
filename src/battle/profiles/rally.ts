import type { SkillData } from '../scene-types.js';
import type { BattleView, Effect, Listener } from '../types.js';
import { buff, entity, param } from './allies/shared.js';

const rally = 'rally-hp-v2';
const renewed = 'rally-renewed';
const mark = (v: BattleView, target: string) => v.modifiers.find(m => m.holder === target && m.key === rally);

export function rallyAmount(v: BattleView, target: string): number {
  const limit = mark(v, target)?.values?.threshold;
  return limit === undefined ? 0 : Math.max(0, limit * v.stat(target, 'hp') - (entity(v, target)?.hp ?? 0));
}

export function clearRally(v: BattleView, target: string): Effect[] {
  const prior = mark(v, target);
  return prior ? [{ kind: 'removeModifier', id: prior.id, reason: 'consumed' }] : [];
}

// Monster_AML_Minion02_01_Ability / RallyHP_Controller_V2 stores an HP ratio,
// not a fixed loss. Spending HP leaves the threshold intact.
export function rallyListener(owner: string, row: SkillData, offset: number, skill?: string): Listener {
  const transfer = param(row, offset);
  const recovery = param(row, offset + 1);
  const healUp = param(row, offset + 2);
  const boost = param(row, offset + 3);
  if (healUp !== 0) throw new Error('未支持非零侵蚀治疗加成 ' + row.id);

  function status(v: BattleView, holder: string, threshold: number): Effect {
    return buff(v, owner, rally, '侵蚀', holder, [], {
      stacking: { policy: 'replace', group: rally }, dispellable: false, values: { threshold },
      inspection: { recipients: [holder], kind: 'debuff', description: '每个不同目标回复当前侵蚀量的 ' + recovery * 100 + '%' },
      listeners: [
        { kind: 'hpChanged', run(event, view) {
          const hp = event.hp;
          if (event.target !== holder || !hp || hp.after <= 0) return [];
          const max = view.stat(holder, 'hp');
          if (hp.kind === 'damage' && hp.before > hp.after) {
            return [status(view, holder, threshold - (1 - transfer) * (hp.before - hp.after) / max)];
          }
          if (hp.kind !== 'healing' || hp.after < threshold * max - 1e-8) return [];
          return [...clearRally(view, holder), buff(view, holder, renewed, '焕新', holder,
            [{ stat: 'all_dmg', amount: boost }], {
              stacking: { policy: 'replace', group: renewed },
              inspection: { recipients: [holder], kind: 'buff', description: '下一次攻击增伤 ' + boost * 100 + '%' },
              listeners: [{ kind: 'attackEnded', run(end, current) {
                const effect = current.modifiers.find(m => m.key === renewed && m.holder === holder);
                return end.actor === holder && effect ? [{ kind: 'removeModifier', id: effect.id, reason: 'consumed' }] : [];
              } }],
            })];
        } },
        { kind: 'attackEnded', run(event, view) {
          if (event.actor !== holder || !event.targets?.length) return [];
          const targets = new Set(event.targets.filter(t => entity(view, t)?.definition.team === 'enemy'));
          const amount = rallyAmount(view, holder) * Math.min(1, recovery * targets.size);
          return amount > 0 ? [{ kind: 'heal', source: holder, target: holder, amount }] : [];
        } },
      ],
    });
  }

  return { kind: 'hpChanged', run(event, v) {
    const { target, hp } = event;
    if (event.actor !== owner || !target || hp?.kind !== 'damage' || hp.after <= 0 || hp.before <= hp.after ||
        (skill && event.context?.skill !== skill) || mark(v, target) || entity(v, target)?.definition.team !== 'ally') return [];
    return [status(v, target, (hp.after + (hp.before - hp.after) * transfer) / v.stat(target, 'hp'))];
  } };
}
