import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { replayVersion } from '../../src/battle/replay-identity.js';
import { actionDamageEntry } from '../../src/battle/presentation.js';
import { attack as skillAttack } from '../../src/battle/profiles/skill-steps.js';
import type { Attack, BattleDamageTrace, BattleDefinition, EntityDefinition, Fact, Hit, TraceEntry } from '../../src/battle/types.js';

const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
function definition(attack: Attack, sharedHp = false): BattleDefinition {
  const entities: EntityDefinition[] = ['actor', 'x', 'y'].map((id, i) => ({
    id, name: id, profile: id, team: i ? 'enemy' : 'ally', slot: i || 1, level: 80,
    element: 'ice', stats: { hp: white(1_000_000), atk: white(100), def: white(100), spd: white(100 - i),
      break_dmg: { mode: 'total', effective: 0 }, break_boost: { mode: 'total', effective: 0 },
      super_break_boost: { mode: 'total', effective: 0 } },
    ...(i ? { toughness: 10, weaknesses: ['fire'] } : {}),
    ...(sharedHp && id === 'y' ? { hpOwner: 'x' } : {}),
  }));
  return { id: 'presentation', version: '1', entities, points: 3, pointLimit: 5,
    opening: [{ kind: 'attack', attack }], profiles: entities.map(({ id }) => ({ id,
      skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
      ...(id === 'actor' ? { conversions: () => [{ id: 'conversion', actor: id, element: 'fire' as const,
        scope: 'attack' as const, multiplier: 1, acceptsPreBreak: true, coefficient: 'settlement' as const }] } : {}),
    })) };
}
function strike(hits: readonly Hit[], extra: Partial<Attack> = {}): Attack {
  return { actor: 'actor', label: 'strike', category: 'skill', element: 'fire', hits, ...extra };
}
function run(attack: Attack, sharedHp = false) {
  const battle = new BattleRuntime(definition(attack, sharedHp), { seed: 1 });
  expect(battle.advance().status).not.toBe('blocked');
  return { battle, damage: battle.history().filter(e => e.kind === 'damage').map(e => e.detail as BattleDamageTrace) };
}

describe('settled damage presentation facts', () => {
  it('keeps theoretical damage, credited damage and actual HP loss distinct in the unified output', () => {
    const { battle } = run(strike([{ targets: ['x'], flat: 10, crit: false }],
      { trueDamage: true, damageKind: 'additional', presentation: { pattern: 'single', primary: 'x' } }));
    const event = battle.history().find(entry => entry.kind === 'damage')!;
    const damage = event.detail as BattleDamageTrace;
    const adjusted: TraceEntry = { ...event, detail: { ...damage, creditedDamage: 200,
      result: { ...damage.result, damage: 500 }, hpBefore: 100, hpAfter: 20 } };
    expect(actionDamageEntry(adjusted)).toMatchObject({ amount: 200, creditedDamage: 200,
      theoreticalDamage: 500, hpLoss: 80, actor: 'actor', target: 'x', sourceTeam: 'ally',
      element: 'fire', kind: 'regular', damageKind: 'additional', trueDamage: true,
      presentation: { pattern: 'single', primary: 'x' }, id: damage.id, sequence: event.sequence });
    expect(actionDamageEntry(event)?.amount).toBe(damage.creditedDamage ?? damage.result.damage);
    expect(damage.hpBefore).not.toBe(100);
  });

  it('preserves fixed damage and counted HP reductions while omitting facts with no recorded HP evidence', () => {
    const event = (detail: Partial<Fact>): TraceEntry => ({ sequence: 7, revision: 1, av: 0,
      cause: 'test', context: {}, kind: 'event', label: detail.kind!,
      detail: { id: 'fact:7', revision: 1, cause: 'test', ...detail } });
    const fixed = event({ kind: 'fixedDamage', actor: 'departed', sourceTeam: 'enemy', target: 'x', amount: 200,
      hp: { kind: 'fixedDamage', before: 50, after: 0, requested: -300 } });
    expect(actionDamageEntry(fixed)).toMatchObject({ amount: 200, creditedDamage: 200,
      theoreticalDamage: 300, hpLoss: 50, actor: 'departed', sourceTeam: 'enemy', kind: 'fixedDamage' });
    const unknown = actionDamageEntry(event({ kind: 'fixedDamage', target: 'x', amount: 20 }))!;
    expect(unknown).toMatchObject({ amount: 20, creditedDamage: 20 });
    expect(unknown).not.toHaveProperty('hpLoss');
    expect(unknown).not.toHaveProperty('theoreticalDamage');
    expect(unknown).not.toHaveProperty('element');
    expect(actionDamageEntry(event({ kind: 'hpChanged', target: 'x', amount: -15,
      hp: { kind: 'convertedLoss', before: 100, after: 85, requested: -25, includeInTotal: true } })))
      .toMatchObject({ amount: 15, creditedDamage: 15, theoreticalDamage: 25, hpLoss: 15, kind: 'hpChanged' });
    expect(actionDamageEntry(event({ kind: 'fixedDamage', target: 'x', amount: 20, excludeFromTotal: true }))).toBeUndefined();
    expect(actionDamageEntry(event({ kind: 'hpChanged', target: 'x', amount: -15,
      hp: { kind: 'cost', before: 100, after: 85, requested: -15 } }))).toBeUndefined();
  });

  it('records the actual attack element independently of the actor element, including true and additional damage', () => {
    const { damage } = run(strike([{ targets: ['x'], flat: 50, crit: false }],
      { trueDamage: true, damageKind: 'additional', presentation: { pattern: 'single', primary: 'x' } }));
    expect(damage).toHaveLength(1);
    expect(damage[0]).toMatchObject({ element: 'fire', trueDamage: true, damageKind: 'additional',
      attackPresentation: { pattern: 'single', primary: 'x' } });
  });

  it('captures break and conversion elements at settlement', () => {
    const { damage } = run(strike(Array.from({ length: 2 }, () => ({ targets: ['x'], flat: 10, toughness: 20, crit: false }))));
    expect(damage.map(d => d.kind)).toEqual(['regular', 'break', 'regular', 'super-break']);
    expect(damage.every(d => d.element === 'fire')).toBe(true);
  });

  it('records elation and dot damage from their actual attacks without changing classification', () => {
    const elation = run(strike([{ targets: ['x'], crit: false,
      elation: { skillMultiplier: 1, effectivePunchline: 1 } }])).damage;
    expect(elation[0]).toMatchObject({ kind: 'elation', element: 'fire', sourceTeam: 'ally' });
    const dot = run(strike([{ targets: ['x'], flat: 10, crit: false }], { damageKind: 'dot' })).damage;
    expect(dot[0]).toMatchObject({ kind: 'regular', element: 'fire', damageKind: 'dot', sourceTeam: 'ally' });
  });

  it('preserves explicit primary and no-primary semantics regardless of the amounts', () => {
    const hits: Hit[] = [{ targets: ['x'], flat: 1, crit: false }, { targets: ['y'], flat: 100, crit: false }];
    const blast = run(strike(hits, { presentation: { pattern: 'blast', primary: 'x' } })).damage;
    expect(blast.map(d => d.attackPresentation)).toEqual([
      { pattern: 'blast', primary: 'x' }, { pattern: 'blast', primary: 'x' },
    ]);
    const aoe = run(strike(hits, { presentation: { pattern: 'aoe' } })).damage;
    expect(aoe.every(d => d.attackPresentation?.pattern === 'aoe' && d.attackPresentation.primary === undefined)).toBe(true);
  });

  it('retains ordered repeated bounce hits and per-hit overrides for mixed attacks', () => {
    const sequence = ['y', 'x', 'y'];
    const hits: Hit[] = [{ targets: ['x', 'y'], flat: 10, crit: false, presentation: { pattern: 'aoe' } },
      ...sequence.map(target => ({ targets: [], flat: 10, crit: false,
        randomTarget: { label: 'bounce', options: () => [{ id: target, label: target }] } }))];
    const { damage } = run(strike(hits));
    expect(damage.map(d => d.target)).toEqual(['x', 'y', ...sequence]);
    expect(damage.slice(0, 2).map(d => d.attackPresentation?.pattern)).toEqual(['aoe', 'aoe']);
    expect(damage.slice(2).map(d => d.attackPresentation?.pattern)).toEqual(['bounce', 'bounce', 'bounce']);
  });

  it('keeps the actual shared-HP receiver and honestly omits unavailable targeting metadata', () => {
    const { damage } = run(strike([{ targets: ['y'], flat: 10, crit: false }]), true);
    expect(damage[0]).toMatchObject({ target: 'y', element: 'fire' });
    expect(damage[0]?.attackPresentation).toBeUndefined();
  });

  it('keeps display annotations outside execution identity and leaves settlement unchanged', () => {
    const plain = strike([{ targets: ['x'], flat: 10, crit: false }]);
    const annotated = { ...plain, presentation: { pattern: 'single' as const, primary: 'x' } };
    expect(replayVersion(definition(annotated))).toBe(replayVersion(definition(plain)));
    expect(run(annotated).battle.snapshot()).toEqual(run(plain).battle.snapshot());
    const withHit = { ...plain, hits: plain.hits.map(h => ({ ...h, presentation: { pattern: 'aoe' as const } })) };
    expect(replayVersion(definition(withHit))).toBe(replayVersion(definition(plain)));
  });

  it('labels shared skill helpers from their explicit target construction', () => {
    const row = { id: 1, name: 'attack', element: 'fire' as const, params: [1], toughness: [1, 1] };
    const single = skillAttack('actor', row, 'basic', ['x']);
    const aoe = skillAttack('actor', row, 'ultimate', ['x'], { aoe: true });
    expect(single.kind === 'attack' && single.attack.presentation).toEqual({ pattern: 'single', primary: 'x' });
    expect(aoe.kind === 'attack' && aoe.attack.presentation).toEqual({ pattern: 'aoe' });
  });
});
