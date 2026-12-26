import { inputFingerprint } from '../replay-identity.js';
import type { BattleView, CompoundProgress, Effect, EntityProfile, Step } from '../types.js';
import { entity, living } from './queries.js';

// Keep the serialized key of pre-existing turbulence replays.
export const punchline = 'moc/30149/punchline';
const echo = 'elation/echo';
export const neutral = 'aha';

export interface Performer {
  readonly actor: string;
  readonly skill: string;
  readonly priority: number;
  readonly last?: boolean;
  readonly permanentCap?: Readonly<Record<number, number>>;
}

export function rankedSpeed(values: readonly number[]): number {
  return values.toSorted((a, b) => b - a).slice(0, 4)
    .reduce((sum, speed, i) => sum + speed / (5 * 2 ** i), 0);
}

function cast(view: BattleView) {
  return living(view, 'ally').filter(e => e.definition.path === 'Elation');
}

export function certifiedBanger(view: BattleView, actor: string): number {
  return view.modifiers.reduce((n, m) => m.holder === actor && m.key === echo ? n + (m.stacks ?? 0) : n, 0);
}

export function pointsFor(view: BattleView, progress?: CompoundProgress): number {
  const fixed = progress && view.modifiers.find(m => m.key === 'elation/fixed')?.values?.points;
  return fixed ?? (view.fieldResources?.[punchline] ?? 0) + view.modifiers.reduce((n, m) =>
    m.key === 'elation/temporary' ? n + (m.stacks ?? 0) : n, 0);
}

export function permanentEcho(view: BattleView, holder: string, amount: number,
  limits: Readonly<Record<number, number>>): Effect {
  const level = view.modifiers.find(m => m.values?.ascension)?.values?.ascension ?? 0;
  const cap = limits[level] ?? limits[0];
  if (cap === undefined) throw new Error('Missing permanent echo cap');
  const id = echo + '/' + holder + '/permanent';
  const previous = view.modifiers.find(m => m.id === id)?.stacks ?? 0;
  return { kind: 'modifier', modifier: { id, source: neutral, holder, key: echo, name: '好活当赏',
    stacks: Math.min(cap, Math.max(0, previous + amount)) } };
}

function award(view: BattleView, members: readonly Performer[], recipients: readonly string[], points: number, id: string): Effect[] {
  return cast(view).flatMap(({ definition: { id: holder } }): Effect[] => {
    if (!recipients.includes(holder) || !points) return [];
    const limit = members.find(m => m.actor === holder)?.permanentCap;
    if (limit) return [permanentEcho(view, holder, points, limit)];
    return [{ kind: 'modifier', modifier: {
      id: echo + '/' + holder + '/' + id, key: echo, holder, source: neutral,
      name: '好活当赏', stacks: points, lifetime: { entity: holder, turns: 2 },
    } }];
  });
}

export function instant(members: readonly Performer[], fixed?: number): Step {
  if (fixed !== undefined && (!Number.isFinite(fixed) || fixed < 0)) throw new Error('Invalid fixed punchline');
  return { kind: 'compute', run(view) {
    const order = (id: string) => entity(view, id)?.definition.slot ?? Infinity;
    const sorted = members.toSorted((a, b) => Number(!!a.last) - Number(!!b.last) ||
      a.priority - b.priority || order(a.actor) - order(b.actor));
    const start: Effect[] = view.modifiers.filter(m => m.blocksAction && m.dispellable !== false &&
      cast(view).some(e => e.definition.id === m.holder))
      .map(m => ({ kind: 'removeModifier', id: m.id, reason: 'dispelled' }));
    const bonus = view.modifiers.reduce((sum, modifier) =>
      modifier.holder === neutral ? sum + (modifier.values?.punchlineOnElationStart ?? 0) : sum, 0);
    if (bonus) start.push({ kind: 'fieldResource', key: punchline, amount: bonus, reason: 'elation-start', source: neutral });
    const marker = 'elation/fixed/' + view.revision;
    if (fixed !== undefined) start.push({ kind: 'modifier', modifier: { id: marker, key: 'elation/fixed', name: '固定笑点',
      source: neutral, holder: neutral, values: { points: fixed } } });
    return [...start, { kind: 'compound', label: '阿哈时刻', members: sorted,
      finish(current, progress) {
        const amount = fixed ?? current.fieldResources?.[punchline] ?? 0;
        return [{ kind: 'batch', effects: [
          ...award(current, members, progress.completed, amount, progress.id),
          ...(fixed !== undefined ? [
            { kind: 'removeModifier' as const, id: marker, reason: 'completed' },
            { kind: 'fieldResource' as const, key: punchline, amount: cast(current).length, reason: 'gain', source: neutral },
          ] : current.modifiers.some(modifier => modifier.values?.retainPunchline === 1) ? [] : [
            { kind: 'fieldResource' as const, key: punchline, amount: -amount, floor: cast(current).length ? 1 : 0,
              reason: 'settlement', source: neutral },
          ]),
        ] }];
      },
    }];
  } };
}

export function neutralProfile(members: readonly Performer[]): EntityProfile {
  const performers = structuredClone(members);
  return { id: neutral, inputKey: inputFingerprint(performers), autoSelectSkill: true,
    inspection: (owner, subject, view) => {
      const raised = view.modifiers.some(m => m.values?.ascension);
      if (owner === subject) return { resources: [{ id: punchline, holder: owner,
        name: raised ? '爽点' : '笑点', value: pointsFor(view) }] };
      return performers.some(p => p.actor === subject) ? { resources: [{ id: echo, holder: subject,
        name: raised ? '绝活共赏' : '好活当赏', value: certifiedBanger(view, subject) }] } : {};
    }, skills: [
    { id: 'instant', name: '阿哈时刻', category: 'skill', plan: view => {
      const entry = view.modifiers.find(m => m.holder === neutral && m.key === 'elation/entry');
      return entry ? [{ kind: 'removeModifier', id: entry.id, reason: 'completed' },
        instant(performers, entry.values!.points!)] : [instant(performers)];
    } },
  ] };
}

export function elationOpening(members: readonly Performer[], base = 80): Step[] {
  return [{ kind: 'spawn', entity: {
    id: neutral, name: '阿哈', profile: neutral, team: 'neutral', slot: 1, level: 80,
    waveProgress: 'preserve', selectable: false, battleEvent: true, occupiesAfterDeath: false,
    naturalActionResource: punchline, stats: { hp: { mode: 'total', effective: 1 },
      spd: { mode: 'split', white: base, convertible: base, converted: 0 } },
  } }, { kind: 'compute', run(view) {
    const ids = cast(view).map(e => e.definition.id);
    const speed = 'elation/speed';
    return [{ kind: 'batch', effects: [
      { kind: 'modifier', modifier: { id: speed, key: speed, holder: neutral, source: neutral, name: '阿哈速度',
        live: [{ id: speed, source: { effectId: speed, instanceId: speed }, target: { entity: neutral, stat: 'spd' },
          stage: 'afterConversion', reads: ids.map(id => ({ entity: id, stat: 'spd', view: 'effective' })),
          evaluate: rankedSpeed }] } },
      ...award(view, members, ids, 20, 'opening'),
      { kind: 'fieldResource', key: punchline, amount: ids.length, reason: 'opening', source: neutral },
    ] }];
  } }];
}
