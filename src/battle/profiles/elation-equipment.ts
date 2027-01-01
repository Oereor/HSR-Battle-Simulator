import { energyGain } from '../energy.js';
import type { LightConeData } from '../scene-types.js';
import type { BattleView, Effect } from '../types.js';
import { certifiedBanger, punchline } from './elation.js';
import type { EquipmentBehavior } from './equipment.js';
import { buff, counter, duration, entity, findModifier, living, modifierId, need } from './queries.js';

function params(values: readonly number[], id: string) {
  return (i: number) => need(values[i], id + '/' + i);
}

function galaxy(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23057';
  const read = params(cone.params, id);
  return { id, hit: ({ attack, hit }) => hit.elation && attack.actor === owner ? { defenseIgnore: read(1) } : {},
    skillUse: [{ id, before: (view, use) =>
      use.actor === owner && use.category === 'ultimate' && use.target === owner && !counter(view, owner, id)
        ? [{ kind: 'counter', entity: owner, key: id, amount: read(3), set: true },
          { kind: 'fieldResource', source: owner, key: punchline, amount: read(2), reason: id }] : [],
    after: (view, use) => use.actor === owner && use.category === 'basic' && counter(view, owner, id) > 0
      ? [{ kind: 'counter', entity: owner, key: id, amount: -1 }] : [] }] };
}

function mushroom(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/21064';
  const read = params(cone.params, id);
  return { id, skillUse: [{ id, before: (view, use) => use.actor === owner && use.category === 'elation'
    ? living(view, 'enemy').map(({ definition: { id: target } }) => buff(view, owner, id, '菇菇嘎嘎历险记', target, [],
      { lifetime: duration(view, target, read(2)), inspection: { kind: 'debuff', recipients: [target] } })) : [] }],
  hit: ({ target, hit }, view) => hit.elation && findModifier(view, owner, id, target) ? { vulnerabilities: read(1) } : {} };
}

function fortune(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23054';
  const read = params(cone.params, id);
  const charge = (view: BattleView) => energyGain(view, {
    affected: owner, source: owner, amount: read(5), scaling: 'fixed', origin: 'equipment',
  });
  const cover = (view: BattleView, target: string) =>
    buff(view, owner, id + '/team', '上上签', target, [{ stat: 'crit_rate', amount: read(1) },
      { stat: 'crit_dmg', amount: read(2) }], { parent: modifierId(view, owner, id, owner) });
  const apply = (view: BattleView) => [
    buff(view, owner, id, '上上签', owner, [{ stat: 'sp_rate', amount: read(4) }],
      { lifetime: duration(view, owner, read(3)) }),
    ...living(view, 'ally').map(({ definition }) => cover(view, definition.id)),
  ];
  return { id, opening: [{ kind: 'compute', run: view => [...apply(view), ...charge(view)] }],
    listeners: () => [{ kind: 'waveStarted', run: (_, view) => charge(view) },
      { kind: 'entitySpawned', run: ({ target }, view) => target && !entity(view, target)?.definition.battleEvent && entity(view, target)?.definition.team === 'ally' &&
        findModifier(view, owner, id, owner) ? [cover(view, target)] : [] }],
    skillUse: [{ id, before: (view, use) => use.actor === owner && use.category === 'ultimate' && use.target &&
      entity(view, use.target)?.definition.team === 'ally' ? apply(view) : [] }] };
}

function stream(owner: string, cone: LightConeData): EquipmentBehavior {
  const id = 'cone/23053';
  const read = params(cone.params, id);
  const turn = id + '/turn';
  const group = id + '/team';
  const limit = id + '/limit';
  const cover = (view: BattleView, target: string) => buff(view, owner, group, '推流', target,
    [{ stat: 'elation_dmg', amount: read(3), aggregation: { group, policy: 'max' } }],
    { parent: modifierId(view, owner, id, owner) });
  return { id, opening: [{ kind: 'compute', run(view) {
    // All ranks grant the same team limit. Release the recorded delta only once,
    // even when the last two holders are removed by the same settlement.
    const marker = buff(view, owner, limit, '花花世界迷人眼', owner, [], {
      onRemove: (_, next) => {
        const delta = next.fieldResources?.[limit] ?? 0;
        if (!delta || next.modifiers.some(m => m.key === limit)) return [];
        return [{ kind: 'fieldResource', key: limit, amount: -delta },
          { kind: 'pointLimit', amount: next.pointLimit - delta }];
      },
    });
    if (view.modifiers.some(m => m.key === limit)) return [marker];
    const count = living(view, 'ally').filter(e => !e.definition.summoner && e.definition.path === 'Elation').length;
    const delta = Math.min(read(2), count * read(1));
    return [{ kind: 'pointLimit', amount: view.pointLimit + delta },
      { kind: 'fieldResource', key: limit, amount: delta }, marker];
  } }], listeners: () => [
    { kind: 'turnStarted', run: () => [{ kind: 'clearCounter', entity: owner, key: turn }] },
    { kind: 'entitySpawned', run: ({ target }, view) => target && !entity(view, target)?.definition.battleEvent && entity(view, target)?.definition.team === 'ally' &&
      findModifier(view, owner, id, owner) ? [cover(view, target)] : [] },
    { kind: 'pointsSpent', run({ actor, amount }, view) {
      if (actor !== owner || !amount) return [];
      const effects: Effect[] = [{ kind: 'counter', key: id, entity: owner, amount, max: read(4) },
        { kind: 'counter', key: turn, entity: owner, amount }];
      if (counter(view, owner, turn) + amount >= read(6) && !findModifier(view, owner, id, owner)) {
        effects.push(buff(view, owner, id, '推流', owner, []),
          ...living(view, 'ally').map(({ definition }) => cover(view, definition.id)));
      }
      return effects;
    } },
  ], hit: ({ attack, hit }, view) => hit.elation && attack.actor === owner
    ? { defenseIgnore: counter(view, owner, id) * read(5) } : {} };
}

function magic(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/129/4';
  const read = params(values, id);
  return { id, listeners: () => [{ kind: 'resourceChanged', run: ({ resource, amount }) =>
    resource?.key === punchline && amount && amount > 0
      ? [{ kind: 'counter', key: id, entity: owner, amount, max: read(1) * read(3) }] : [] }],
  hit: ({ attack, hit }, view) => hit.elation &&
    (attack.actor === owner || entity(view, attack.actor)?.definition.summoner === owner)
    ? { defenseIgnore: read(0) + Math.floor(counter(view, owner, id) / read(1)) * read(2) } : {} };
}

function punk(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/325/2';
  const read = params(values, id);
  function update(view: BattleView): Effect[] {
    const value = view.stat(owner, 'elation_dmg');
    const tier = value >= read(2) ? 2 : value >= read(1) ? 1 : 0;
    if (tier <= (findModifier(view, owner, id, owner)?.stacks ?? 0)) return [];
    return [buff(view, owner, id, '零号关卡朋克洛德', owner,
      [{ stat: 'crit_dmg', amount: read(tier + 2) }], { stacks: tier })];
  }
  return { id, opening: [{ kind: 'compute', run: update }],
    listeners: () => (['modifierAdded', 'modifierChanged', 'modifierRemoved'] as const)
      .map(kind => ({ kind, run: (_, view) => update(view) })) };
}

function actorSet(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/133/4';
  const read = params(values, id);
  return { id, skillUse: [{ id, before(view, use) {
    const target = use.target;
    if (use.actor !== owner || !target || target === owner || !['skill', 'ultimate'].includes(use.category) ||
        entity(view, target)?.definition.team !== 'ally') return [];
    const effects = [buff(view, owner, id, '戏梦点星的伶人', target, [{ stat: 'elation_dmg', amount: read(0) }],
      { lifetime: duration(view, target, read(1)) })];
    if (certifiedBanger(view, owner) >= read(2)) for (const { definition } of living(view, 'ally')) {
      effects.push(buff(view, owner, id + '/team', '戏梦点星的伶人', definition.id,
        [{ stat: 'crit_dmg', amount: read(3) }], { lifetime: duration(view, definition.id, read(4)) }));
    }
    return effects;
  } }] };
}

function instant(owner: string, values: readonly number[]): EquipmentBehavior {
  const id = 'set/329/2';
  const read = params(values, id);
  return { id, opening: [{ kind: 'compute', run: view => view.stat(owner, 'elation_dmg') >= read(1)
    ? [{ kind: 'advanceBatch', targets: [{ entity: owner, ratio: read(2) }] }] : [] }] };
}

export const elationCones = { 21064: mushroom, 23053: stream, 23054: fortune, 23057: galaxy };
export const elationSets = { '129/4': magic, '133/4': actorSet, '325/2': punk, '329/2': instant };
