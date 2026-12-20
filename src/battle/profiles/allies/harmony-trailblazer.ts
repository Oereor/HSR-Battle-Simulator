import { energyGain } from '../../energy.js';
import type { CharacterDefinition } from '../../composition.js';
import type { PlayerData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Hit, Step } from '../../types.js';
import { buff, duration, energyMax, entity, findModifier, living, modifierId, need, options, param, rank, skill, trace } from '../queries.js';
import { basic, grantEnergy } from '../skill-steps.js';

const dance = 'backup-dancer';
const sharing = 'harmony-share';

function share(view: BattleView, data: PlayerData, holder: string, parent: string): Effect {
  const key = 'harmony-share-recipient';
  const id = modifierId(view, data.id, key, holder);
  const ratio = rank(data, '800604', 0);
  return buff(view, data.id, key, '击破特攻共享', holder, [], {
    parent, live: [{
      id: `${id}/break`, source: { instanceId: id, effectId: key, entity: data.id },
      target: { entity: holder, stat: 'break_dmg' }, stage: 'conversion',
      reads: [{ entity: data.id, stat: 'break_dmg', view: 'convertible' }],
      evaluate: values => need(values[0], id) * ratio,
    }],
  });
}

function passive(data: PlayerData): Step[] {
  const owner = data.id;
  return [{ kind: 'compute', run(view) {
    const effects: Effect[] = [];
    if (data.eidolon >= 2) effects.push(buff(view, owner, 'harmony-charge', '能量恢复效率提高', owner,
      [{ stat: 'sp_rate', amount: rank(data, '800602', 0) }],
      { lifetime: duration(view, owner, rank(data, '800602', 1)) }));
    if (data.eidolon >= 4) {
      const parent = modifierId(view, owner, sharing, owner);
      effects.push(buff(view, owner, sharing, '击破特攻共享', owner, [], { visible: false, dispellable: false }),
        ...living(view, 'ally').filter(ally => ally.definition.id !== owner)
          .map(ally => share(view, data, ally.definition.id, parent)));
    }
    return effects;
  } }];
}

function technique(data: PlayerData): Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'compute', run: view => living(view, 'ally').map(({ definition: { id } }) =>
    buff(view, data.id, 'harmony-technique', row.name ?? String(row.id), id, [{ stat: 'break_dmg', amount: param(row, 0) }],
      { lifetime: duration(view, id, param(row, 1)) })) }];
}

function dancer(view: BattleView, data: PlayerData, holder: string): Effect {
  const row = skill(data, 'ultimate');
  return buff(view, data.id, dance, '伴舞', holder, [{ stat: 'break_dmg', amount: param(row, 2) }],
    holder === data.id ? { lifetime: { ...duration(view, data.id, param(row, 0)), boundary: 'start' } }
      : { parent: modifierId(view, data.id, dance, data.id) });
}

function profile(data: PlayerData): EntityProfile {
  const owner = data.id;
  const row = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const cost = need(row.cost, '800602/cost');
  const stance = need(row.toughness?.[0], '800602/toughness');
  const bounces = 4 + (data.eidolon >= 6 ? rank(data, '800606', 0) : 0);
  const scaling = { stat: 'atk', ratio: param(row, 0) } as const;
  const label = row.name ?? String(row.id);
  return {
    id: owner,
    skills: [basic(data), {
      id: 'skill', name: label, category: 'skill', copyable: true,
      legal: view => view.points >= cost, targets: view => options(view, 'enemy'),
      pay: () => [{ kind: 'points', actor: owner, amount: -cost }],
      plan: (_view, actor, target) => target ? [{ kind: 'attack', attack: {
        actor, label, category: 'skill', followUpTarget: target, element: data.element,
        presentation: { pattern: 'bounce', primary: target },
        hits: [
          { targets: [target], scaling, toughness: stance * (1 + trace(data, '8006102', 0)) },
          ...Array.from({ length: bounces }, (_, index): Hit => ({
            targets: [], scaling, toughness: stance * 0.5,
            randomTarget: { label: `${label}·弹射 ${index + 1}`, options: next => options(next, 'enemy') },
          })),
        ],
      } }] : [],
    }, {
      id: 'ultimate', name: ultimate.name ?? String(ultimate.id), category: 'ultimate', energyCost: energyMax(data),
      targets: () => [{ id: owner, label: data.name }],
      plan: view => [dancer(view, data, owner), ...living(view, 'ally')
        .filter(ally => ally.definition.id !== owner).map(ally => dancer(view, data, ally.definition.id)),
      ...grantEnergy(owner, ultimate)],
    }],
    afterDamage: (detail, attack) => detail.kind === 'regular' && attack.actor === owner &&
      attack.category === 'skill' && !attack.damageKind ? grantEnergy(owner, row) : [],
    skillUse: data.eidolon < 1 ? [] : [{ id: 'harmony-first-refund', after(view, use) {
      if (use.actor !== owner || use.skill !== 'skill' || entity(view, owner)?.counters['harmony-refunded']) return [];
      return [{ kind: 'counter', entity: owner, key: 'harmony-refunded', amount: 1 },
        { kind: 'points', actor: owner, amount: rank(data, '800601', 0) }];
    } }],
    listeners: () => [{
      kind: 'entitySpawned', run(event, view) {
        const target = event.target;
        if (!target || target === owner || !living(view, 'ally').some(e => e.definition.id === target)) return [];
        const root = findModifier(view, owner, sharing, owner);
        return [...(root ? [share(view, data, target, root.id)] : []),
          ...(findModifier(view, owner, dance, owner) ? [dancer(view, data, target)] : [])];
      },
    }, {
      kind: 'toughnessBroken', run(event, view) {
        if (!event.target) return [];
        const target = entity(view, event.target);
        if (target?.definition.team !== 'enemy' ||
          event.breakLayer === 'extra' && target.extraToughness?.onBreak !== 'standard') return [];
        const effects = energyGain(view, { affected: owner, origin: 'talent', scaling: 'base', amount: param(skill(data, 'talent'), 0) });
        const delay = trace(data, '8006103', 0);
        if (delay && target.hp > 0 && event.actor && entity(view, event.actor)?.definition.team === 'ally') {
          effects.push({ kind: 'advanceBatch', targets: [{ entity: event.target, ratio: -delay }] });
        }
        return effects;
      },
    }],
    conversions(attack, target, view, provider, scope) {
      if (scope !== 'attack' || !findModifier(view, provider, dance, attack.actor) ||
          entity(view, target)?.definition.team !== 'enemy') return [];
      const multiplierAtStart = (current: BattleView) => {
        const count = Math.min(5, Math.max(1, options(current, 'enemy').length));
        return param(ultimate, 1) * (1 + trace(data, '8006101', 5 - count));
      };
      return [{ id: dance, actor: attack.actor, element: attack.element, order: 1,
        multiplier: param(ultimate, 1), multiplierAtStart, scope,
        acceptsPreBreak: true, coefficient: 'settlement' }];
    },
  };
}

export const harmonyTrailblazerDefinition: CharacterDefinition = {
  openingRules: {},
  avatarId: 8006, form: 0, maxSupportedEidolon: 6,
  profiles: data => [profile(data)], passive, technique,
  entryParts: (choice, data) => choice.kind === 'technique'
    ? [{ phase: 'enter', priority: -80, steps: technique(data) }] : undefined,
};
