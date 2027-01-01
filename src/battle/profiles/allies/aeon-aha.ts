import { inputFingerprint } from '../../replay-identity.js';
import { isShieldGrant } from '../../shield.js';
import type { PlayerData, SkillData } from '../../scene-types.js';
import type { BattleView, Effect, EntityProfile, Fact, Hit, Step } from '../../types.js';
import { certifiedBanger, neutral, pointsFor, punchline } from '../elation.js';
import { activeTrace, buff, counter, duration, entity, findModifier, living, modifierId, need, options,
  param, skill, trace } from '../queries.js';

const wish = 'wish';
const arrival = 'aha-arrival';
const envoy = 'aha-envoy';
const threshold = 'aha-threshold';
const aid = 'aha-aid';
const firstUltimate = 'aha-first-ultimate';
const enemies = (view: BattleView) => options(view, 'enemy').map(o => o.id);

export function aeonTechnique(data: PlayerData): Step[] {
  const row = skill(data, 'technique');
  return [{ kind: 'modifier', modifier: { id: 'elation/entry', key: 'elation/entry', holder: neutral,
    source: data.id, name: row.name!, values: { points: param(row, 0) }, dispellable: false } },
  { kind: 'enqueue', request: { kind: 'extra', actor: neutral, skill: 'instant', label: row.name! } }];
}

export function aeonAhaProfile(data: PlayerData & { readonly ascension?: readonly SkillData[] }): EntityProfile {
  const actor = data.id;
  const basic = skill(data, 'basic');
  const cast = skill(data, 'skill');
  const ultimate = skill(data, 'ultimate');
  const performance = skill(data, 'elation');
  const talent = skill(data, 'talent');
  const ascension = data.ascension?.find(s => s.level === (data.eidolon >= 2 ? 2 : 1));
  if (!ascension) throw new Error('Missing ascension 151129');
  const rank = data.eidolon >= 1 ? data.ranks['151101'] : undefined;
  const fourth = data.eidolon >= 4 ? data.ranks['151104'] : undefined;
  const sixth = data.eidolon >= 6 ? data.ranks['151106'] : undefined;
  const gain = (amount: number, source = actor): Effect => ({ kind: 'counter', entity: actor, key: wish,
    amount, max: param(talent, 10), resource: { source } });
  const raised = (v: BattleView) => !!findModifier(v, actor, arrival, actor);
  const hit = (v: BattleView, targets: readonly string[], skillMultiplier: number, toughness: number,
    effectivePunchline = certifiedBanger(v, actor)): Hit => ({
    targets, elation: { skillMultiplier, effectivePunchline }, toughness,
  });
  const teamBuff = (view: BattleView, target: string) => buff(view, actor, 'aha-rank1', '增笑', target,
    [{ stat: 'merrymake', amount: need(rank?.[1], '151101/1') }], { parent: modifierId(view, actor, 'aha-aura', actor) });
  return { id: actor, inputKey: inputFingerprint(data),
    inspection: (owner, subject, v) => owner === subject ? {
      resources: [{ id: wish, name: '愿力', value: counter(v, owner, wish), max: param(talent, 10), holder: owner }],
    } : {},
    listeners: () => [
      { kind: 'battleStarted', run(_, v) {
        const effects: Effect[] = [];
        if (rank) effects.push(gain(need(rank[0], '151101/0')), buff(v, actor, 'aha-aura', '增笑', actor, [], { visible: false }));
        if (activeTrace(data, '1511103')) {
          const instanceId = modifierId(v, actor, 'aha-speed', actor);
          const read = (i: number) => trace(data, '1511103', i);
          effects.push(buff(v, actor, 'aha-speed', '速度转欢愉度', actor, [], { live: [{
            id: instanceId, source: { instanceId, entity: actor, effectId: 'aha-speed' },
            target: { entity: actor, stat: 'elation_dmg' }, stage: 'conversion',
            reads: [{ entity: actor, stat: 'spd', view: 'convertible' }],
            evaluate: ([spd]) => spd! >= read(1) ? read(3) : spd! >= read(0) ? read(2) : 0,
          }] }), { kind: 'advanceBatch', targets: [{ entity: actor, ratio: read(4) }] });
        }
        return effects;
      } },
      { kind: 'entitySpawned', run({ target }, v) {
        if (!target || !activeTrace(data, '1511601')) return [];
        const unit = entity(v, target)?.definition;
        if (unit?.team !== 'enemy' || unit.battleEvent || unit.hpOwner) return [];
        const minimum = sixth ? need(sixth[0], '151106/0') : 0;
        return [{ kind: 'modifier', modifier: {
          id: modifierId(v, actor, 'debt', target), key: 'debt', name: '欢愉负债', holder: target, source: actor,
          dispellable: false, hpRecoveryBlockedRatio: minimum,
          damageSuppression: { fraction: trace(data, '1511601', 0), carryLimit: sixth ? minimum : trace(data, '1511601', 2) },
        } }];
      } },
      { kind: 'entitySpawned', run: ({ target }, v) => rank && target && living(v, 'ally').some(e => e.definition.id === target)
        ? [teamBuff(v, target)] : [] },
      ...(['healed', 'modifierAdded', 'modifierChanged'] as const).map(kind => ({
        kind, run: (event: Fact, v: BattleView) => {
          const source = event.actor;
          if (kind !== 'healed' && !isShieldGrant(event)) return [];
          return event.target === actor && source && source !== actor && activeTrace(data, '1511102') &&
            entity(v, source)?.definition.team === 'ally' && counter(v, actor, aid) < trace(data, '1511102', 1)
            ? [gain(trace(data, '1511102', 0), source), { kind: 'counter' as const, entity: actor, key: aid, amount: 1 }] : [];
        },
      })),
      { kind: 'turnStarted', run: ({ actor: source }, v) => source && findModifier(v, actor, envoy, source)
        ? [gain(param(cast, 5), source)] : [] },
      { kind: 'turnEnded', run: event => event.actor === neutral ? [{ kind: 'clearCounter', entity: actor, key: threshold }] : [] },
      { kind: 'resourceChanged', run({ resource, amount }, v) {
        if (resource?.key !== punchline) return [];
        if (resource.reason === 'settlement' && raised(v)) {
          const refund = Math.floor(resource.before * param(ascension, 0));
          return refund ? [{ kind: 'fieldResource', key: punchline, source: actor, amount: refund, reason: 'refund' }] : [];
        }
        if (!amount || amount < 0 || resource.after < param(talent, 1) || counter(v, actor, threshold)) return [];
        return [{ kind: 'counter', entity: actor, key: threshold, amount: 1 }, gain(param(talent, 2)),
          ...living(v, 'ally').map(({ definition: { id } }) => buff(v, actor, 'aha-team', talent.name!, id,
            [{ stat: 'crit_dmg', amount: param(talent, 8) }], { lifetime: duration(v, id, param(talent, 9)) }))];
      } },
    ],
    skillUse: [{ id: 'aha-passive', after(v, use) {
      if (use.actor !== actor) return [];
      if (['basic', 'skill', 'elation'].includes(use.category)) return [gain(param(talent, 6))];
      if (use.category !== 'ultimate' || !sixth || counter(v, actor, firstUltimate)) return [];
      return [{ kind: 'counter', entity: actor, key: firstUltimate, amount: 1 },
        { kind: 'fieldResource', key: punchline, source: actor, amount: need(sixth[1], '151106/1') },
        ...(entity(v, neutral) ? [{ kind: 'advanceBatch' as const, targets: [{ entity: neutral, ratio: need(sixth[2], '151106/2') }] }] : []),
      ];
    } }],
    hit: ({ attack, hit }, v) => {
      if (attack.actor !== actor) return {};
      const extraPoints = fourth && hit.elation ? living(v, 'ally').reduce((sum, { definition }) =>
        definition.id !== actor && !definition.battleEvent ? sum + certifiedBanger(v, definition.id) : sum, 0) : 0;
      return { ...(raised(v) ? { defenseIgnore: param(ascension, 1) } : {}),
        ...(fourth && extraPoints ? { effectivePunchlineDelta: extraPoints * need(fourth[0], '151104/0') } : {}) };
    },
    skills: [
      { id: 'basic', name: basic.name!, category: 'basic', targets: v => options(v, 'enemy'),
        plan: (v, _, target) => [{ kind: 'attack', attack: { actor, label: basic.name!, category: 'basic',
          element: data.element, hits: [hit(v, [target!], param(basic, 0), basic.toughness![0]!)] } },
        { kind: 'points', actor, amount: 1 }] },
      { id: 'skill', name: cast.name!, category: 'skill', legal: v => v.points >= cast.cost!,
        targets: v => options(v, 'ally').filter(o => o.id !== actor && !entity(v, o.id)?.definition.summoner),
        pay: () => [{ kind: 'points', actor, amount: -cast.cost! }],
        plan: (v, _, target) => [
          ...v.modifiers.filter(m => m.source === actor && m.key === envoy && m.holder !== target)
            .map((m): Effect => ({ kind: 'removeModifier', id: m.id, reason: 'retarget' })),
          buff(v, actor, envoy, '「欢愉」令使', target!, [{ stat: 'elation_dmg', amount: param(cast, 0) }]),
          { kind: 'enqueue', request: { actor, kind: 'followUp', label: cast.name!, skill: 'envoy-attack' } },
        ] },
      { id: 'envoy-attack', name: cast.name!, category: 'followUp', insertOnly: true,
        plan(v) {
          const targets = enemies(v);
          const steps: Step[] = [{ kind: 'attack', attack: { actor, category: 'followUp', element: data.element,
            label: cast.name!, hits: [hit(v, targets, param(cast, 1), cast.toughness![1]!)] } }];
          const ally = v.modifiers.find(m => m.source === actor && m.key === envoy)?.holder;
          if (ally && activeTrace(data, '1511101')) {
            steps.push({ kind: 'attack', attack: { actor: ally, category: 'followUp', damageKind: 'additional',
              element: entity(v, ally)?.definition.element ?? data.element, label: '令使附加伤害',
              hits: [hit(v, targets, trace(data, '1511101', 0), 0, certifiedBanger(v, ally))] } },
            { kind: 'points', actor, amount: trace(data, '1511101', 2) });
          }
          return steps;
        } },
      { id: 'ultimate', name: ultimate.name!, category: 'ultimate', legal: v => counter(v, actor, wish) >= param(talent, 7),
        pay: () => [gain(-param(ultimate, 0)), { kind: 'clearCounter', entity: actor, key: aid }],
        plan(v) {
          const hits = [hit(v, enemies(v), param(ultimate, 1), ultimate.toughness![1]!)];
          for (let i = 0; i < param(ultimate, 2); i++) hits.push({
            ...hit(v, [], param(ultimate, 3), ultimate.toughness![0]!),
            randomTarget: { label: ultimate.name!, options: current => options(current, 'enemy') },
          });
          return [
            ...(entity(v, neutral) ? [{ kind: 'advanceBatch' as const, targets: [{ entity: neutral, ratio: param(ultimate, 4) }] }] : []),
            buff(v, actor, arrival, '欢愉万相', actor, [{ stat: 'crit_rate', amount: param(ascension, 2) }],
              { values: { ascension: data.eidolon >= 2 ? 2 : 1 }, lifetime: { ...duration(v, actor, param(ultimate, 5)), boundary: 'start' } }),
            { kind: 'attack', attack: { actor, category: 'ultimate', label: ultimate.name!, element: data.element, hits } },
          ];
        } },
      { id: 'elation', name: performance.name!, category: 'elation', insertOnly: true,
        plan: (v, _, _target, progress) => [
          { kind: 'attack', attack: { actor, category: 'elation', label: performance.name!, element: data.element,
            hits: [hit(v, enemies(v), param(performance, 0), performance.toughness![1]!, pointsFor(v, progress))] } },
          { kind: 'compute', run(current) {
            const targets = enemies(current);
            const factor = fourth ? 1 + need(fourth[1], '151104/1') : 1;
            const amount = (progress?.currentDamage() ?? 0) * param(performance, 1) * factor;
            return amount > 0 && targets.length ? [{ kind: 'attack', attack: { actor, category: 'elation',
              label: performance.name! + '·真实伤害', element: data.element, damageKind: 'additional', trueDamage: true,
              hits: [{ targets, flat: amount / targets.length, crit: false }] } }] : [];
          } },
        ] },
    ] };
}
