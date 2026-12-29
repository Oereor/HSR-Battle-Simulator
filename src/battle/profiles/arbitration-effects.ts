import { isLiving } from '../lifecycle.js';
import type { StageEffectConfig } from '../stage-catalog.js';
import type { BattleView, Effect, EntityState, Fact, Listener, Step } from '../types.js';
import { neutral } from './elation.js';
import type { PlayerField } from './player-catalog.js';
import { buff, entity, living, need } from './queries.js';

export const arbitrationRageLayers = 'arbitration/rage-layers';
const rageName = '轮次最终伤害提高';

type EffectProfile = Pick<PlayerField, 'entry'> & {
  readonly listeners?: readonly Listener[];
  readonly opening?: readonly Step[];
};

function mark(config: StageEffectConfig, holder: string, modifier: Partial<Extract<Effect, { kind: 'modifier' }>['modifier']>): Effect {
  const key = 'stage-effect/' + config.id;
  return { kind: 'modifier', modifier: { id: key + '/' + holder, key, holder, name: config.name, source: key,
    dispellable: false, ...modifier } };
}

function recipients(view: BattleView) {
  return living(view, 'ally').filter(({ definition }) => !definition.summoner);
}

function created(
  eligible: (unit: EntityState, view: BattleView) => boolean, effect: (id: string, view: BattleView) => readonly Effect[],
): Listener {
  return { kind: 'entitySpawned', run: ({ target }, view) => {
    const unit = target && entity(view, target);
    return unit && isLiving(unit) && eligible(unit, view) ? effect(unit.definition.id, view) : [];
  } };
}

function enter(config: StageEffectConfig, run: (view: BattleView) => readonly Step[]): EffectProfile {
  return { entry: [{ label: config.name, phase: 'enter', priority: -90, steps: [{ kind: 'compute', run }] }] };
}

function openingHpLoss(config: StageEffectConfig): EffectProfile {
  const ratio = need(config.params[0], String(config.id));
  return enter(config, view => [{ kind: 'batch', effects: recipients(view).map(({ definition, maxHp }) =>
    ({ kind: 'loseHp', source: 'stage-effect/' + config.id, target: definition.id, amount: maxHp * ratio, floor: 1 })) }]);
}

function openingSpeed(config: StageEffectConfig): EffectProfile {
  const param = (index: number) => need(config.params[index], config.id + '/' + index);
  return enter(config, view => {
    const candidates = recipients(view).map(({ definition }) =>
      ({ actor: definition.id, slot: definition.slot, speed: view.stat(definition.id, 'spd') }));
    const fastest = candidates.toSorted((a, b) => b.speed - a.speed || a.slot - b.slot).slice(0, param(0));
    const slowest = candidates.toSorted((a, b) => a.speed - b.speed || a.slot - b.slot).slice(0, param(2));
    const source = 'stage-effect/' + config.id;
    return [{ kind: 'batch', effects: [
      ...fastest.map(({ actor }) => buff(view, source, source + '/slow', config.name, actor,
        [{ stat: 'spd', operation: 'whiteRatio', amount: -param(1) }])),
      ...slowest.map(({ actor }) => buff(view, source, source + '/fast', config.name, actor,
        [{ stat: 'spd', operation: 'whiteRatio', amount: param(3) }])),
    ] }];
  });
}

function bleed(config: StageEffectConfig): EffectProfile {
  const amount = need(config.params[0], String(config.id));
  const run = ({ actor }: Fact, view: BattleView): Effect[] => {
    const unit = actor && entity(view, actor);
    const owner = unit && unit.definition.summoner && entity(view, unit.definition.summoner);
    // The native modifier is installed by OnListenCharacterCreate. An assist event is only a clock.
    return unit && isLiving(unit) && unit.definition.team === 'ally' && unit.definition.battleEventType !== 'assist' &&
      !(owner && owner.definition.avatarId === 1407)
      ? [{ kind: 'loseHp', source: 'stage-effect/' + config.id, target: unit.definition.id, amount, consumeShield: true }]
      : [];
  };
  return { listeners: [{ kind: 'turnStarted', run }, { kind: 'extraTurnStarted', run }] };
}

function armor(config: StageEffectConfig): EffectProfile {
  const max = need(config.params[0], config.id + '/max');
  const reduction = need(config.params[1], config.id + '/reduction');
  const key = 'stage-effect/' + config.id;
  const stacks = (holder: string, count: number, view: BattleView): Effect => {
    const prior = view.modifiers.find(modifier => modifier.key === key && modifier.holder === holder);
    return { kind: 'modifier', modifier: {
      id: prior?.id ?? key + '/' + holder + '/' + view.revision,
      name: config.name, key, holder, source: key, dispellable: false, stacks: count,
      damageTaken: { reductions: count * reduction },
    } };
  };
  return { listeners: [
    created(({ definition }) => definition.team === 'enemy', (id, view) => [stacks(id, max, view)]),
    { kind: 'phaseStarted', run: ({ target }, view) => {
      const unit = target && entity(view, target);
      return unit && unit.definition.team === 'enemy' && unit.definition.elite ? [stacks(unit.definition.id, max, view)] : [];
    } },
    { kind: 'attackEnded', run: ({ targets }, view) => [...new Set(targets)].flatMap(holder => {
      const modifier = view.modifiers.find(item => item.key === key && item.holder === holder);
      if (!modifier || !modifier.stacks || !view.entities.some(unit => unit.definition.id === holder && isLiving(unit))) return [];
      const next = modifier.stacks - 1;
      return next ? [stacks(holder, next, view)] : [{ kind: 'removeModifier', id: modifier.id, reason: 'armor-depleted' }];
    }) },
  ] };
}

function elation(config: StageEffectConfig): EffectProfile {
  const ratio = need(config.params[0], config.id + '/elation');
  const points = need(config.params[1], config.id + '/punchline');
  const source = 'stage-effect/' + config.id;
  return { listeners: [
    created(({ definition }) => definition.team === 'ally', (id, view) =>
      [buff(view, source, source, config.name, id, [{ stat: 'elation_dmg', amount: ratio }])]),
    created(({ definition }) => definition.id === neutral, id => [mark(config, id, { values: { punchlineOnElationStart: points } })]),
  ] };
}

function basicPenetration(config: StageEffectConfig): EffectProfile {
  const penetration = need(config.params[0], String(config.id));
  return { listeners: [created(({ definition }) => definition.team === 'ally' && !!definition.avatarId && !definition.summoner,
    id => [mark(config, id, { damageDealt: { categories: ['basic'], penetration }, values: { basicAsElationForGluttony: 1 } })])] };
}

function leadPenetration(config: StageEffectConfig): EffectProfile {
  const penetration = need(config.params[0], String(config.id));
  return enter(config, view => recipients(view).toSorted((a, b) => a.definition.slot - b.definition.slot).slice(0, 1)
    .map(({ definition }) => mark(config, definition.id, { damageDealt: { categories: ['skill', 'ultimate'], penetration } })));
}

const registry = new Map<string, (config: StageEffectConfig) => EffectProfile>([
  ['ChallengePeakBattle_BaseAbility_0018', bleed],
  ['ChallengePeakBattle_BaseAbility_0030', openingHpLoss],
  ['ChallengePeakBattle_EnhancedAbility_0030', openingHpLoss],
  ['ChallengePeakBattle_BaseAbility_0016', openingSpeed],
  ['ChallengePeakBattle_EnhancedAbility_0016', openingSpeed],
  ['ChallengePeakBattle_EnhancedAbility_0021', armor],
  ['ChallengePeakBattle_BaseAbility_Plugins_0032', basicPenetration],
  ['ChallengePeakBattle_BaseAbility_Plugins_0019', elation],
  ['ChallengePeakBattle_BaseAbility_Plugins_0022', leadPenetration],
]);

export function rageListeners({ firstCycle, increment }: { readonly firstCycle: number; readonly increment: number }): Listener[] {
  const apply = (holder: string, layers: number, view: BattleView): Effect => {
    const prior = view.modifiers.find(modifier => modifier.key === arbitrationRageLayers && modifier.holder === holder);
    return { kind: 'modifier', modifier: {
      id: prior?.id ?? arbitrationRageLayers + '/' + holder + '/' + view.revision,
      key: arbitrationRageLayers, name: rageName, source: arbitrationRageLayers, holder, stacks: layers, dispellable: false,
      damageDealt: { original: 1 + increment * layers },
    } };
  };
  return [
    { kind: 'cycleStarted', run: ({ amount }, view) => {
      if (amount === undefined || amount < firstCycle) return [];
      const layers = (view.fieldResources?.[arbitrationRageLayers] ?? 0) + 1;
      return [
        { kind: 'fieldResource', key: arbitrationRageLayers, amount: 1, reason: 'cycle', source: arbitrationRageLayers },
        ...view.entities.filter(unit => unit.definition.team === 'ally' && isLiving(unit))
          .map(unit => apply(unit.definition.id, layers, view)),
      ];
    } },
    created(({ definition }) => definition.team === 'ally', (id, view) => {
      const layers = view.fieldResources?.[arbitrationRageLayers] ?? 0;
      return layers > 0 ? [apply(id, layers, view)] : [];
    }),
  ];
}

export function composeArbitrationEffects(effects: readonly StageEffectConfig[],
  rage?: { readonly firstCycle: number; readonly increment: number }): EffectProfile {
  const profiles = effects.map(effect => {
    const compose = registry.get(effect.ability);
    if (!compose) throw new Error('尚未实现的关卡效果 ' + effect.id);
    return compose(effect);
  });
  return { opening: profiles.flatMap(profile => profile.opening ?? []), entry: profiles.flatMap(profile => profile.entry ?? []),
    listeners: [...profiles.flatMap(profile => profile.listeners ?? []), ...(rage ? rageListeners(rage) : [])] };
}
