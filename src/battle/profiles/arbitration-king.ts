import { formationTargets } from '../formation.js';
import { inputFingerprint } from '../replay-identity.js';
import type { SkillData } from '../scene-types.js';
import type { BattleView, Effect, EntityDefinition, EntityProfile, Skill, Step } from '../types.js';
import { aggroTargets } from './aggro.js';
import { attack, enemySkill, hit, queueSecond } from './arbitration-knight.js';
import { enemyDefinition, nextSummonGeneration, type BoundEnemyData } from './enemies.js';
import { pointsFor, punchline } from './elation.js';
import { buff, cleanDebuffs, counter, duration, entity, living, need, options, param } from './queries.js';

const area = { pattern: 'aoe' } as const;
const phaseFlag = 'king-ai';
const captive = 'king-captive';
const occupiedHand = 'king-hand-occupant';
const gameHand = 'king-hidden-hand';
const gluttony = 'king-gluttony';
const growth = 'king-growth';
const crazy = 'king-crazy-points';
const lead = 'king-points-lead';
const cheer = 'king-cheer';
const mania = 'king-mania';
const dirtyHp = 'king-mania-recovery-limit';
const lostHp = 'king-lost-hp';
const endurance = 'king-interrupt-endurance';
const set = (entity: string, key: string, amount: number): Effect => ({ kind: 'counter', entity, key, amount, set: true });
const name = (skill: SkillData) => skill.name ?? String(skill.id);
const party = (view: BattleView) => options(view, 'ally').map(option => option.id);
const excludeServants = (view: BattleView, actor: string) => aggroTargets(view, actor, true);

export function bindArbitrationKing(data: BoundEnemyData, palms: readonly BoundEnemyData[], closedHands: readonly BoundEnemyData[]) {
  const actor = data.id;
  const assist = actor + '/gluttony-assist';
  const playerAssist = actor + '/magician-assist';
  const support = data.support;
  if (!support) throw new Error('缺少超银河欢愉魔术秀配置');
  const row = (index: number) => enemySkill(data, 503501200 + index);
  const first = row(1);
  const feast = row(2);
  const grasp = row(3);
  const crush = row(4);
  const gift = row(5);
  const roulette = row(6);
  const pass = row(7);
  const indulgence = row(8);
  const rescue = row(9);
  const appetite = row(10);
  const eruption = row(11);
  const grow = row(12);
  const catastrophe = row(13);
  const contest = row(14);
  const instinct = row(15);
  const phase = (view: BattleView) => entity(view, actor)?.phase ?? 1;
  const flag = (view: BattleView) => counter(view, actor, phaseFlag) || 1;
  const isSecond = (view: BattleView) => counter(view, actor, 'native-second-action') === entity(view, actor)?.turns;
  const matches = (wantedPhase: number, ...flags: number[]) => (view: BattleView) =>
    phase(view) === wantedPhase && flags.includes(flag(view));

  function summon(template: BoundEnemyData, slot: number, generation: number, inheritWeakness?: EntityDefinition): EntityDefinition {
    return {
      ...enemyDefinition(template, slot, template.id + '/' + generation + '/' + slot, actor, generation),
      natural: false, ...(inheritWeakness?.weaknesses ? { weaknesses: inheritWeakness.weaknesses } : {}),
    };
  }

  function captiveUnit(view: BattleView): string | undefined {
    return view.modifiers.find(modifier => modifier.key === captive && modifier.source === actor)?.holder;
  }

  function clearCaptive(view: BattleView): Effect[] {
    return view.modifiers.filter(modifier => modifier.key === captive && modifier.source === actor)
      .map(modifier => ({ kind: 'removeModifier', id: modifier.id, reason: 'released' }));
  }

  function hands(view: BattleView) {
    return living(view, 'enemy').filter(unit => unit.definition.summoner === actor &&
      closedHands.some(template => unit.definition.profile === template.profileId));
  }

  function release(view: BattleView): Effect[] {
    return [...clearCaptive(view),
      ...hands(view).map(({ definition }): Effect => ({ kind: 'depart', entity: definition.id, reason: 'hand-game-ended' }))];
  }

  function crushPlan(view: BattleView): Step[] {
    const target = captiveUnit(view);
    return [set(actor, phaseFlag, flag(view) === 3 ? 4 : 1), ...release(view),
      ...(target ? [attack(actor, crush, 'quantum', [hit(crush, [target], param(grasp, 0))],
        { pattern: 'single', primary: target })] : [])];
  }

  function captiveIsAlone(view: BattleView): boolean {
    if (phase(view) !== 1) return false;
    const target = captiveUnit(view);
    return !!target && !!entity(view, target)?.hp && !living(view, 'ally').some(({ definition }) =>
      definition.id !== target && !definition.summoner);
  }

  function queueCaptiveExecution(view: BattleView): Effect[] {
    const label = name(crush);
    if (!captiveIsAlone(view) || view.requests.some(request =>
      request.actor === actor && request.label === label && request.priority === 'reaction')) return [];
    return [{ kind: 'enqueue', request: {
      actor, kind: 'ability', label, priority: 'reaction', phase: 'actionEnd', actorPolicy: 'living',
      eligible: captiveIsAlone, steps: [{ kind: 'compute', run: crushPlan }],
    } }];
  }

  function pointLead(view: BattleView, points: number, initial = false): Effect[] {
    const playerPoints = pointsFor(view);
    const previous = counter(view, actor, lead);
    const next = playerPoints > points || initial && playerPoints === points ? 1 : playerPoints < points ? 2 : previous;
    if (previous === next) return [];
    const remove: Effect[] = view.modifiers.filter(modifier => modifier.source === actor &&
      (modifier.key === cheer || modifier.key === mania))
      .map(modifier => ({ kind: 'removeModifier', id: modifier.id, reason: 'point-lead-changed' }));
    const winners = next === 1 ? living(view, 'ally').map(unit => unit.definition.id) : [actor];
    return [set(actor, lead, next), ...remove,
      ...winners.map(id => next === 1 ? buff(view, actor, cheer, '欢笑', id,
        [{ stat: 'crit_rate', amount: param(contest, 9) }], { dispellable: false }) :
        buff(view, actor, mania, '疯狂', id, [{ stat: 'all_dmg', amount: param(contest, 0) }], { dispellable: false })),
      ...(!initial ? [{ kind: 'advanceBatch' as const,
        targets: winners.map(entity => ({ entity, ratio: param(contest, next === 1 ? 7 : 6) })) }] : []),
    ];
  }

  function gainCrazy(view: BattleView, amount: number): Effect[] {
    const multiplier = counter(view, actor, lead) === 1 ? 1 + param(grow, 3) : 1;
    const points = Math.min(9999, counter(view, actor, crazy) + amount * multiplier);
    return [set(actor, crazy, points), ...pointLead(view, points)];
  }

  function charge(view: BattleView): Step[] {
    const empowered = counter(view, actor, growth) > 0;
    return [set(actor, phaseFlag, empowered ? 5 : 3), set(actor, growth, empowered ? 2 : 1),
      ...gainCrazy(view, param(grow, empowered ? 2 : 1))];
  }

  function addMania(target: string, amount: number): Step[] {
    return [{ kind: 'compute', run: view => {
      if (counter(view, actor, lead) !== 2 || !entity(view, target)?.hp) return [];
      const current = view.modifiers.find(modifier => modifier.source === actor && modifier.key === dirtyHp && modifier.holder === target);
      return [buff(view, actor, dirtyHp, '疯狂', target, [], {
        hpRecoveryBlockedRatio: Math.min(1, (current?.hpRecoveryBlockedRatio ?? 0) + amount), dispellable: false,
      })];
    } }];
  }

  function finalAttack(view: BattleView): Step[] {
    return [set(actor, phaseFlag, 4), set(actor, growth, 1), ...gainCrazy(view, param(catastrophe, 2)),
      attack(actor, catastrophe, 'quantum', [{ ...hit(catastrophe, party(view)),
        after: (_current, target) => addMania(target, param(contest, 5)),
      }], area),
      { kind: 'compute', run: current => living(current, 'ally').flatMap(({ definition }) =>
        definition.energyMax ? [{ kind: 'energy', entity: definition.id,
          amount: -definition.energyMax * param(catastrophe, 1), source: actor }] : []) }];
  }

  function kingRoulette(target: string, round: number): Step[] {
    return [{ kind: 'compute', run: view => {
      const owner = entity(view, actor);
      if (!owner?.hp || !entity(view, target)?.hp || phase(view) !== 2) return [];
      const scale = Math.pow(param(roulette, 6), round);
      const probability = Math.min(1, param(roulette, 4) * round);
      const burst: Effect = { kind: 'loseHp', source: actor, target: actor,
        amount: owner.maxHp * param(roulette, 1) * scale, floor: 1 };
      const afterSafe = (): Step[] => round > param(roulette, 2) - param(roulette, 3)
        ? [burst] : [attack(actor, roulette, 'quantum', [hit(roulette, [target], param(roulette, 0) * scale)],
          { pattern: 'single', primary: target }), ...kingRoulette(target, round + 1)];
      return [{ kind: 'chance', label: name(roulette) + ' · 第 ' + round + ' 枪',
        probability: () => probability, success: () => [burst], failure: afterSafe }];
    } }];
  }

  function playerRoulette(targets: readonly string[], round: number): Step[] {
    return [{
      kind: 'choose', label: name(pass) + ' · 第 ' + round + ' 枪', input: 'player', stageChoice: true,
      options: view => targets.some(id => entity(view, id)?.hp) && phase(view) === 2 ? [
        { id: 'shoot', label: '开枪' }, ...(round > 1 ? [{ id: 'give-up', label: '放弃' }] : []),
      ] : [],
      onEmpty: () => [],
      select: (id, view) => {
        if (id === 'give-up') return [];
        const boss = entity(view, actor);
        if (!boss?.hp) return [];
        const punchlines = view.fieldResources?.[punchline] ?? 0;
        const probability = Math.min(1, Math.max(0, param(pass, 4) * round -
          Math.min(param(pass, 7) * punchlines, param(pass, 8))));
        const scale = Math.min(8, Math.pow(param(pass, 6), round));
        const burst = (current: BattleView): Step[] => targets.flatMap(target => {
          const unit = entity(current, target);
          if (!unit?.hp) return [];
          return [{ kind: 'loseHp', source: actor, target, amount: unit.maxHp * param(pass, 1) * scale, consumeShield: true },
            ...(!unit.definition.summoner && unit.energy ? [{ kind: 'energy' as const, entity: target, amount: -unit.energy, source: actor }] : [])];
        });
        return [{ kind: 'chance', label: name(pass) + ' · 炸膛', probability: () => probability, success: burst,
          failure: current => round > param(pass, 2) - param(pass, 3) ? burst(current) : [
            { kind: 'fixedDamage', source: targets[0]!, target: actor, amount: boss.maxHp * param(pass, 0) * scale },
            ...playerRoulette(targets, round + 1),
          ],
        }];
      },
    }];
  }

  const stageOneBasic: Skill = {
    id: String(first.id), name: name(first), category: 'skill',
    legal: view => matches(2, 4)(view) || matches(1, 1)(view) || matches(1, 2, 5)(view) && isSecond(view),
    plan: view => {
      const isPhaseOne = phase(view) === 1;
      const targets = formationTargets(view.entities, 'ally', 'leftToRight');
      const hits = targets.filter(unit => !unit.definition.summoner).map(({ definition: { id } }) =>
        hit(first, targets.filter(unit => unit.definition.id === id || unit.definition.summoner === id)
          .map(unit => unit.definition.id)));
      return [set(actor, phaseFlag, isPhaseOne ? flag(view) === 5 ? 5 : 2 : 1), attack(actor, first, 'quantum', hits, area)];
    },
  };

  const skills: Skill[] = [stageOneBasic, {
    id: String(feast.id), name: name(feast), category: 'skill', legal: matches(1, 4),
    plan: view => [set(actor, phaseFlag, 5), attack(actor, feast, 'quantum', [hit(feast, party(view))], area)],
  }, {
    id: String(grasp.id), name: name(grasp), category: 'skill',
    legal: view => matches(1, 2, 5)(view) && !isSecond(view),
    targets: excludeServants, targetSelection: 'random', plan: (view, _owner, target) => {
      if (!target) return [];
      const leader = entity(view, actor)?.definition;
      const hands = closedHands.map((template, i) => summon(template, i === 0 ? 1 : 5,
        nextSummonGeneration(view, template, actor), leader));
      return [set(actor, phaseFlag, flag(view) + 1),
        ...hands.map((entity): Effect => ({ kind: 'spawn', entity })),
        { kind: 'choose', input: 'random', label: name(grasp),
          options: () => hands.map(hand => ({ id: hand.id, label: hand.name })),
          select: (id, current) => [
            { kind: 'modifier', modifier: {
              ...buff(current, actor, captive, name(grasp), target, [], { values: { control: 1 }, dispellable: false }).modifier,
              blocksAction: true, unselectable: true,
            } },
            ...hands.map(hand => buff(current, actor, gameHand, name(grasp), hand.id, [], { dispellable: false })),
            buff(current, actor, occupiedHand, name(grasp), id, [], { dispellable: false, visible: false }),
            { kind: 'compute', run: queueCaptiveExecution },
          ] }];
    },
  }, {
    id: String(crush.id), name: name(crush), category: 'skill', legal: matches(1, 3, 6),
    plan: crushPlan,
  }, {
    id: String(gift.id), name: name(gift), category: 'skill', legal: matches(2, 3),
    plan: view => [set(actor, phaseFlag, 4), attack(actor, gift, 'quantum', [hit(gift, party(view))], area)],
  }, {
    id: String(roulette.id), name: name(roulette), category: 'skill', legal: matches(2, 1), targets: excludeServants, targetSelection: 'random',
    plan: (_view, _actor, target) => target ? [set(actor, phaseFlag, 2), ...kingRoulette(target, 1)] : [],
  }, {
    id: String(pass.id), name: name(pass), category: 'skill', legal: matches(2, 2), targets: excludeServants, targetSelection: 'random',
    plan: (view, _actor, target) => target ? [
      set(actor, phaseFlag, 3),
      set(actor, 'king-player-roulette', counter(view, actor, 'king-player-roulette') + 1),
      ...playerRoulette(counter(view, actor, 'king-player-roulette') === 0 ? [target] : party(view), 1),
    ] : [],
  }, {
    id: String(eruption.id), name: name(eruption), category: 'skill', legal: matches(3, 1, 3),
    plan: view => [set(actor, phaseFlag, flag(view) + 1), ...gainCrazy(view, param(eruption, 2)),
      attack(actor, eruption, 'quantum', Array.from({ length: 5 }, () => ({
        ...hit(eruption, party(view), param(eruption, counter(view, actor, growth) > 0 ? 1 : 0) / 5, 0.2),
        after: (_current, target) => addMania(target, param(contest, 5) / 5),
      })), area)],
  }, {
    id: String(grow.id), name: name(grow), category: 'skill', legal: matches(3, 2, 4),
    plan: charge,
  }, {
    id: String(catastrophe.id), name: name(catastrophe), category: 'skill', legal: matches(3, 5),
    plan: finalAttack,
  }];

  const assistProfile: EntityProfile = { id: assist, autoSelectSkill: true, skills: [{
    id: String(indulgence.id), name: name(indulgence), category: 'skill', plan: view => [
      ...living(view, 'enemy').flatMap(({ definition, weaknessBroken }): Step[] => [
        ...cleanDebuffs(view, definition.id, 'control', Infinity),
        ...(weaknessBroken ? [{ kind: 'exitBreak' as const, target: definition.id }] : []),
      ]),
      attack(actor, indulgence, 'quantum', [{ targets: party(view), crit: false, energyOnHit: indulgence.energy ?? 0,
        elation: { skillMultiplier: param(indulgence, 0), effectivePunchline: 0 } }], area),
    ],
  }] };

  const showProfile: EntityProfile = {
    id: playerAssist,
    skills: [{
      id: String(support.id), name: support.name, category: 'ultimate', energyCost: support.cost,
      plan: view => {
        const targets = options(view, 'enemy').map(({ id }) => id);
        return [{ kind: 'attack', attack: {
          actor: playerAssist, label: support.name, element: 'quantum', category: 'ultimate', presentation: area,
          hits: support.hitSplits.flatMap(split => targets.map(target => ({
            targets: [target], scaling: { stat: 'hp', entity: target, ratio: support.maxHpRatio * split },
            toughness: support.toughness * split, crit: false, baseDamageOnly: true,
          }))),
        } }];
      },
    }],
    listeners: () => [{
      kind: 'skillEnded', run: event => event.actor === playerAssist
        ? [{ kind: 'fieldResource', key: punchline, amount: param(contest, 2), source: playerAssist, reason: 'magician-assist' }]
        : event.sourceTeam === 'ally' ? [{ kind: 'energy', entity: playerAssist, source: event.actor ?? playerAssist,
          amount: support.energy * param(contest, event.category === 'elation' ? 3 : 4) }] : [],
    }],
  };

  function supportBonus(view: BattleView, id: string): Effect {
    return buff(view, playerAssist, 'king-magician-bonus', '幻乐主的庇佑', id, [], {
      damageDealt: { original: 1 + pointsFor(view) * param(contest, 1) }, dispellable: false,
    });
  }

  const king: EntityProfile = { id: actor, inputKey: inputFingerprint({ data, palms, closedHands }),
    phaseRecovery: { id: 'king-phase', name: '阶段转换' }, autoSelectSkill: true, skills,
    listeners: () => [{
      kind: 'entitySpawned', run: event => event.target === actor
        ? palms.map((hand, i) => ({ kind: 'spawn', entity: summon(hand, i === 0 ? 2 : 4, 1) })) : [],
    }, {
      kind: 'skillEnded', run: (event, view) => event.actor === actor && phase(view) <= 2 ? queueSecond(view, actor) : [],
    }, {
      kind: 'compoundEnded', steps: (event, view) => {
        if (event.reason !== '阿哈时刻' || !captiveUnit(view) || !hands(view).length) return [];
        return [{
          kind: 'choose', input: 'player', stageChoice: true, label: name(rescue),
          options: current => hands(current).map(({ definition }) => ({ id: definition.id, label: definition.name })),
          onEmpty: () => [],
          select: (id, current) => {
            const selected = entity(current, id);
            const correct = current.modifiers.some(marker => marker.key === occupiedHand && marker.holder === id);
            if (!selected || !correct) {
              const others = hands(current).filter(({ definition }) => definition.id !== id);
              return [ ...(selected ? [{ kind: 'depart' as const, entity: id, reason: 'aha-hand-exploded' }] : []),
                ...(others.length ? [attack(actor, rescue, 'quantum', others.map(({ definition }) => ({
                  targets: [definition.id], scaling: { stat: 'hp', entity: definition.id, ratio: param(rescue, 0) },
                  crit: false, baseDamageOnly: true,
                })), area)] : []) ];
            }
            return [{ kind: 'loseHp', source: event.actor ?? actor, target: id, amount: selected.hp }];
          },
        }];
      }, run: () => [],
    }, {
      kind: 'attackEnded', run: (event, view) => {
        if (phase(view) !== 3 || counter(view, actor, lead) !== 1 || !event.actor ||
          !view.modifiers.some(modifier => modifier.key === cheer && modifier.holder === event.actor)) return [];
        return view.modifiers.filter(modifier => modifier.source === actor && modifier.key === dirtyHp).map((modifier): Effect => {
          const remaining = (modifier.hpRecoveryBlockedRatio ?? 0) - param(contest, 8);
          return remaining > 0 ? { kind: 'modifier', modifier: { ...modifier, hpRecoveryBlockedRatio: remaining } }
            : { kind: 'removeModifier', id: modifier.id, reason: 'cheered' };
        });
      },
    }, {
      kind: 'healed', run: (event, view) => event.actor === actor && event.target === actor &&
        event.hp?.before === 0 && phase(view) === 2 && entity(view, assist)?.hp
        ? [{ kind: 'setActionReady', targets: [{ entity: assist }] }] : [],
    }, {
      kind: 'toughnessBroken', run: (event, view) =>
        event.target === actor && event.breakLayer !== 'extra' && phase(view) === 3 && counter(view, actor, growth) === 2
          ? [set(actor, growth, 1), set(actor, phaseFlag, 4)] : [],
    }, {
      kind: 'resourceChanged', run: (event, view) => phase(view) === 3 && event.resource?.key === punchline
        ? [...pointLead(view, counter(view, actor, crazy)),
          ...living(view, 'ally').map(unit => supportBonus(view, unit.definition.id))]
        : [],
    }, {
      kind: 'entitySpawned', run: (event, view) => {
        const newcomer = event.target && entity(view, event.target);
        if (!newcomer || newcomer.definition.team !== 'ally' || newcomer.definition.battleEvent || phase(view) !== 3) return [];
        const id = newcomer.definition.id;
        return [supportBonus(view, id),
          ...(counter(view, actor, lead) === 1 ? [buff(view, actor, cheer, '欢笑', id,
            [{ stat: 'crit_rate', amount: param(contest, 9) }], { dispellable: false })] : [])];
      },
    }, {
      kind: 'hpChanged', run: (event, view) => {
        const boss = entity(view, actor);
        if (event.target !== actor || !event.hp || !boss?.hp || boss.phase !== 3 ||
          event.hp.after >= event.hp.before || view.modifiers.some(mod => mod.holder === actor && mod.key === endurance)) return [];
        const lost = counter(view, actor, lostHp) + (event.hp.before - event.hp.after) / boss.maxHp;
        if (lost < param(instinct, 0)) return [set(actor, lostHp, lost)];
        const attackNow = counter(view, actor, growth) === 2;
        const immune = buff(view, actor, endurance, '无故喧嚣的本能', actor, [], { dispellable: false });
        const remove: Effect = { kind: 'removeModifier', id: immune.modifier.id, reason: 'completed' };
        return [set(actor, lostHp, 0), ...cleanDebuffs(view, actor, 'control', Infinity),
          { kind: 'modifier', modifier: { ...immune.modifier, immuneToControl: true } },
          { kind: 'enqueue', request: {
            actor, kind: 'ability', label: name(attackNow ? catastrophe : grow), scope: 'attached', phase: 'actionEnd',
            priority: 'reaction', actorPolicy: 'living', onCancel: [remove],
            steps: [{ kind: 'compute', run: attackNow ? finalAttack : charge }, remove],
          } }];
      },
    }, {
      kind: 'entityDeparted', run: (event, view) =>
        event.target && entity(view, event.target)?.definition.team === 'ally' ? queueCaptiveExecution(view) : [],
    }, {
      kind: 'entityDied', run: (event, view) => {
        const hand = event.target && entity(view, event.target);
        if (hand && hand.definition.team === 'ally') return queueCaptiveExecution(view);
        const target = captiveUnit(view);
        if (!hand || !target || hand.definition.summoner !== actor ||
          !event.holderModifiers?.some(marker => marker.key === gameHand)) return [];
        if (!event.holderModifiers.some(marker => marker.key === occupiedHand)) return [{
          kind: 'enqueue', request: { actor, kind: 'ability', label: name(crush), scope: 'attached', phase: 'actionEnd',
            steps: [{ kind: 'compute', run: current => [attack(actor, crush, 'quantum', [hit(crush, party(current), param(grasp, 4))], area)] }],
          },
        }];
        const effects: Effect[] = [
          ...release(view), { kind: 'fieldResource', key: punchline, amount: param(grasp, 1), source: actor, reason: 'hand-rescue' },
          ...living(view, 'ally').map(({ definition }): Effect => ({
            kind: 'modifier', modifier: {
              ...buff(view, actor, 'king-rescue-penetration', name(grasp), definition.id, [],
                { lifetime: duration(view, definition.id, param(grasp, 3)) }).modifier,
              damageDealt: { penetration: param(grasp, 2) },
            },
          })),
        ];
        return effects;
      },
    }, {
      kind: 'phaseStarted', run: (event, view) => {
        if (event.target !== actor) return [];
        const reset = [set(actor, phaseFlag, 1), set(actor, growth, 0), ...release(view),
          ...living(view, 'enemy').filter(({ definition }) => definition.summoner === actor)
            .map(({ definition }): Effect => ({ kind: 'depart', entity: definition.id, reason: 'boss-phase' }))];
        if (event.amount === 3) {
          const points = param(grow, 0);
          return [...reset, { kind: 'setActionReady', targets: [{ entity: actor }] },
            set(actor, crazy, points), ...pointLead(view, points, true),
            { kind: 'spawn', entity: {
              id: playerAssist, profile: playerAssist, name: support.name, team: 'ally', level: data.level, summoner: actor,
              slot: 1, natural: false, occupiesFormation: false, selectable: false, battleEvent: true,
              energyMax: support.energy, initialEnergy: 0, stats: { hp: { mode: 'total', effective: support.hp } },
            } },
            ...living(view, 'ally').map(unit => supportBonus(view, unit.definition.id)),
            buff(view, actor, 'king-punchline-retention', '幻乐主的庇佑', actor, [], {
              values: { retainPunchline: 1 }, dispellable: false,
            })];
        }
        if (event.amount !== 2) return reset;
        return [...reset, { kind: 'setActionReady', targets: [{ entity: actor }] },
          { kind: 'spawn', entity: {
            id: assist, profile: assist, name: '贪欢时刻', team: 'enemy', level: data.level, summoner: actor,
            slot: 1, occupiesFormation: false, selectable: false, battleEvent: true,
            stats: { hp: { mode: 'total', effective: 1 }, spd: { mode: 'total', effective: need(data.assistSpeed, assist) } },
          } },
          { kind: 'modifier', modifier: {
            id: gluttony + '/' + actor, key: gluttony, name: name(appetite), source: actor, holder: actor, dispellable: false,
            repeatRecovery: { phase: 2, threshold: 1 - param(appetite, 0), single: param(appetite, 1),
              normal: param(appetite, 2), elation: param(appetite, 3), multiple: param(appetite, 4), interrupt: true },
          } },
        ];
      },
    }],
  };

  return { profiles: [king, assistProfile, showProfile, ...[...palms, ...closedHands].map(({ id }): EntityProfile => ({ id, skills: [] }))] };
}
