import { describe, expect, it } from 'vitest';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDamageTrace, BattleDefinition, EntityDefinition, Element, Hit, Step } from '../../src/battle/types.js';

function entity(id: string, team: EntityDefinition['team'], overrides: Partial<EntityDefinition> = {}): EntityDefinition {
  const white = (value: number) => ({ mode: 'split' as const, white: value, convertible: value, converted: 0 });
  return {
    id, name: id, profile: id, team, slot: 1, level: 80,
    stats: { hp: white(50_000), def: white(1000), spd: white(team === 'ally' ? 100 : 80) },
    ...overrides,
  };
}

function scenario(opening: readonly Step[], defender = entity('target', 'enemy', {
  toughness: 60, weaknesses: ['quantum'],
}), attacker = entity('ally', 'ally'), others: readonly EntityDefinition[] = []): BattleDefinition {
  const entities = [attacker, defender, ...others];
  return {
    id: 'weakness-break', version: '1', opening, points: 3, pointLimit: 5,
    entities, profiles: entities.map(({ id }) => ({
      id, skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    })),
  };
}

function damage(battle: BattleRuntime): BattleDamageTrace[] {
  return battle.history().filter(({ kind }) => kind === 'damage').map(({ detail }) => detail as BattleDamageTrace);
}

function strike(element: Element, hits: readonly Partial<Hit>[], options: { damageKind?: 'additional' | 'dot' } = {}): Step {
  return { kind: 'attack', attack: {
    actor: 'ally', label: 'Strike', element, category: 'skill', ...options,
    hits: hits.map(hit => ({ targets: ['target'], flat: 100, crit: false, ...hit })),
  } };
}

function target(battle: BattleRuntime) {
  return battle.snapshot().entities.find(({ definition }) => definition.id === 'target')!;
}

describe('Ordinary weakness break', () => {
  it('rejects ordinary toughness on allied entities', () => {
    expect(() => new BattleRuntime(scenario([], undefined, entity('ally', 'ally', { toughness: 30 }))))
      .toThrow('Ordinary toughness is only supported for enemies');
  });

  it('uses pre-hit toughness for every segment of ordinary direct damage', () => {
    const battle = new BattleRuntime(scenario([{ kind: 'attack', attack: {
      actor: 'ally', label: 'Three segments', element: 'quantum', category: 'skill',
      hits: [30, 30, 0].map(toughness => ({ targets: ['target'], flat: 100, toughness, crit: false })),
    } }]));
    battle.advance();
    const traces = damage(battle);
    expect(traces.map(({ result }) => result.mitigation.toughnessMultiplier)).toEqual([0.9, 0.9, 0.9, 1]);
    const [ , triggeringHit, independentBreak ] = traces;
    expect(independentBreak).toMatchObject({ kind: 'break', origin: { cause: triggeringHit?.id, hit: 2 } });
    expect(new Set(traces.map(({ id }) => id)).size).toBe(4);
    expect(battle.snapshot().modifiers.find(({ key }) => key === 'weakness-break:quantum')?.stacks).toBe(1);
  });

  it('caps and deduplicates Entanglement per attack and target', () => {
    const both = { targets: ['target', 'other'], toughness: 60 };
    const other = entity('other', 'enemy', { toughness: 60, weaknesses: ['quantum'] });
    const battle = new BattleRuntime(scenario([
      strike('quantum', [both, both]),
      strike('quantum', Array<Partial<Hit>>(7).fill({ targets: ['target', 'other'] })),
      strike('quantum', [{}], { damageKind: 'additional' }),
      strike('quantum', [{}], { damageKind: 'dot' }),
      strike('quantum', [{}]), strike('quantum', [{}]), strike('quantum', [{}]), strike('quantum', [{}]),
    ], undefined, undefined, [other]));
    battle.advance();
    expect(battle.snapshot().modifiers.filter(({ key }) => key === 'weakness-break:quantum')
      .map(({ holder, stacks }) => [holder, stacks])).toEqual([['target', 5], ['other', 2]]);
    expect(damage(battle).filter(({ kind }) => kind === 'break')).toHaveLength(2);
  });

  it('adds a Wind Shear layer on re-break and keeps the break-time attacker modifiers', () => {
    const attacker = entity('ally', 'ally', { stats: { ...entity('ally', 'ally').stats, spd: { mode: 'total', effective: 60 } } });
    const defender = entity('target', 'enemy', { toughness: 30, weaknesses: ['wind'] });
    const opening = scenario([strike('wind', [{ toughness: 30 }])], defender, attacker);
    const battle = new BattleRuntime({ ...opening, profiles: [{
      id: attacker.id,
      skills: [{ id: 'strike', name: 'Strike', category: 'skill', plan: () => [
        strike('wind', [{ toughness: 30 }]),
        { kind: 'modifier', modifier: { id: 'late', key: 'late', name: 'Late', source: attacker.id, holder: attacker.id } },
      ] }],
      breakDamage: ({ attackerModifiers }) => ({ vulnerabilities: attackerModifiers?.some(({ key }) => key === 'late') ? 1 : 0 }),
    }, opening.profiles[1]!] });
    const firstTick = battle.advance().window!;
    expect(firstTick.actor).toBe(defender.id);
    battle.submit(firstTick.id, 'wait');
    const rebreak = battle.advance().window!;
    expect(rebreak.actor).toBe(attacker.id);
    battle.submit(rebreak.id, 'strike');
    expect(battle.advance().window?.actor).toBe(defender.id);
    const ticks = damage(battle).filter(({ kind, result }) => kind === 'break' && result.kind === 'dot');
    expect(ticks.map(({ result }) => 'elementMultiplier' in result ? result.elementMultiplier : undefined)).toEqual([1, 2]);
    expect(ticks[1]!.result.damage).toBeCloseTo(ticks[0]!.result.damage * 2);
  });

  it('ends the target on lethal direct damage and records lethal independent break without status', () => {
    const defender = entity('target', 'enemy', {
      toughness: 30, weaknesses: ['quantum'],
      stats: { ...entity('target', 'enemy').stats, hp: { mode: 'split', white: 10, convertible: 10, converted: 0 } },
    });
    const direct = new BattleRuntime(scenario([strike('quantum', [{ toughness: 30 }])], defender));
    direct.advance();
    expect(damage(direct).map(({ kind }) => kind)).toEqual(['regular']);
    expect(target(direct)).toMatchObject({ hp: 0, toughness: 30 });
    expect(direct.history().some(({ label }) => label === 'toughnessBroken')).toBe(false);

    const viaBreak = new BattleRuntime(scenario([strike('quantum', [{ toughness: 30, flat: 0 }])], defender));
    viaBreak.advance();
    expect(damage(viaBreak).map(({ kind }) => kind)).toEqual(['regular', 'break']);
    expect(target(viaBreak)).toMatchObject({ hp: 0, toughness: 0, ag: 10_000 });
    expect(viaBreak.history().some(({ label }) => label === 'toughnessBroken')).toBe(true);
    expect(viaBreak.snapshot().modifiers).toHaveLength(0);
  });

  it('shows the legal effect outcomes and preserves base break on resistance', () => {
    const defender = entity('target', 'enemy', {
      toughness: 30, weaknesses: ['quantum'],
      stats: { ...entity('target', 'enemy').stats, effect_res: { mode: 'total', effective: 0.4 } },
    });
    const battle = new BattleRuntime(scenario([strike('quantum', [{ toughness: 30 }])], defender), { mode: 'observed' });
    const window = battle.advance().window!;
    expect(window).toMatchObject({ kind: 'decision', label: '纠缠 · 效果命中' });
    expect(window.options.map(({ id }) => id)).toEqual(['yes', 'no']);
    expect(() => battle.submit(window.id, 'illegal')).toThrow();
    battle.submit(window.id, 'no');
    battle.advance();
    expect(target(battle)).toMatchObject({ toughness: 0, ag: 4500 });
    expect(battle.snapshot().modifiers).toHaveLength(0);
    const decision = battle.history().find(({ kind, label }) => kind === 'decision' && label === window.label);
    expect((decision?.detail as { probability: number }).probability).toBeCloseTo(0.9);
  });

  it('separates base, potential and applied reduction across locks, weakness and efficiency', () => {
    const attacker = entity('ally', 'ally', {
      stats: { ...entity('ally', 'ally').stats, break_efficiency: { mode: 'total', effective: 0.5 } },
    });
    const battle = new BattleRuntime(scenario([
      { kind: 'lockToughness', entity: 'target', locked: true },
      strike('quantum', [{ toughness: 50 }]),
      { kind: 'lockToughness', entity: 'target', locked: false },
      strike('wind', [{ toughness: 20 }]),
      strike('wind', [{ toughness: 20, ignoreWeakness: 0.5 }]),
      strike('quantum', [{ toughness: 50 }]),
    ], undefined, attacker));
    battle.advance();
    const hits = damage(battle).flatMap((entry) => entry.kind === 'regular' ? [entry.toughness] : []);
    expect(hits.map(({ base, potential, applied }) => [base, potential, applied])).toEqual([
      [50, 75, 0], [20, 0, 0], [20, 15, 15], [50, 75, 45],
    ]);
  });

  it('reads live break effect for burn while preserving the original direct hit', () => {
    const attacker = entity('ally', 'ally', {
      natural: false, stats: { ...entity('ally', 'ally').stats, break_dmg: { mode: 'split', convertible: 1, converted: 0 } },
    });
    const battle = new BattleRuntime(scenario([
      strike('fire', [{ toughness: 30 }]),
      { kind: 'modifier', modifier: {
        id: 'be', source: 'ally', holder: 'ally', key: 'be', name: 'Increased BE',
        resolved: [{ id: 'be:break', source: { effectId: 'be', instanceId: 'be', entity: 'ally' },
          target: { entity: 'ally', stat: 'break_dmg' }, layer: 'convertible', operation: 'add', value: 0.25 }],
      } },
    ], entity('target', 'enemy', { toughness: 30, weaknesses: ['fire'] }), attacker));
    battle.advance();
    const hits = damage(battle).filter(hit => hit.kind === 'break');
    expect(hits.map(h => [h.origin.breakEffect, h.result.breakEffect])).toEqual([[1, 1], [1, 1.25]]);
  });

  it('uses source snapshot and live target defense and resistance on delayed damage', () => {
    const defender = entity('target', 'enemy', {
      toughness: 30, weaknesses: ['quantum'], resistances: { quantum: 0.2 },
    });
    const attacker = entity('ally', 'ally', {
      natural: false, stats: { ...entity('ally', 'ally').stats, break_dmg: { mode: 'split', convertible: 1, converted: 0 } },
    });
    const witness = entity('witness', 'ally', { natural: false });
    const definition = scenario([
      strike('quantum', [{ toughness: 30, defenseIgnore: 0.5, penetration: 0.3 }]),
      { kind: 'modifier', modifier: {
        id: 'be', source: 'witness', holder: 'ally', key: 'be', name: 'Increased BE',
        resolved: [{ id: 'be:break', source: { effectId: 'be', instanceId: 'be', entity: 'witness' },
          target: { entity: 'ally', stat: 'break_dmg' }, layer: 'convertible', operation: 'add', value: 1 }],
      } },
      { kind: 'modifier', modifier: {
        id: 'defenses', source: 'ally', holder: 'target', key: 'defenses', name: 'Reduced defense and resistance',
        damageTaken: { element: 'quantum', resistanceReduction: 0.1 },
        resolved: [{ id: 'defenses:def', source: { effectId: 'defenses', instanceId: 'defenses', entity: 'ally' },
          target: { entity: 'target', stat: 'def' }, layer: 'convertible', operation: 'whiteRatio', value: -0.2 }],
      } },
      { kind: 'depart', entity: 'ally', reason: 'test' },
    ], defender, attacker, [witness]);
    const rules = { ...definition, profiles: definition.profiles.map(profile => profile.id === witness.id
      ? { ...profile, breakDamage: () => ({ defenseIgnore: 0.1, penetration: 0.1 }) }
      : profile) };
    const battle = new BattleRuntime(rules);
    battle.advance();
    const [regular, direct, delayed] = damage(battle);
    expect(regular?.result.defense.ignore).toBe(0.5);
    expect(direct?.result).toMatchObject({ kind: 'direct', breakEffect: 1, defense: { effective: 900, ignore: 0.1 },
      resistance: { effective: 0.1, penetration: 0.1 } });
    expect(delayed?.result).toMatchObject({ kind: 'entanglement', breakEffect: 1, defense: { effective: 800, ignore: 0 },
      resistance: { effective: 0.1, penetration: 0 }, mitigation: { toughnessMultiplier: 1 } });
    expect(target(battle).toughness).toBe(30);
    expect(BattleRuntime.replay(rules, battle.exportReplay()).history()).toEqual(battle.history());
  });

  it('consumes frozen opening and other clocks, retaining break until the next natural opportunity', () => {
    const defender = entity('target', 'enemy', { toughness: 30, weaknesses: ['ice', 'fire'], initialAgRatio: 0 });
    const attacker = entity('ally', 'ally', { natural: false });
    const battle = new BattleRuntime(scenario([
      strike('ice', [{ toughness: 30 }]),
      { kind: 'modifier', modifier: {
        id: 'clock', key: 'clock', name: 'Natural-turn clock', holder: 'target', source: 'ally',
        lifetime: { entity: 'target', turns: 2 },
      } },
    ], defender, attacker));
    expect(battle.advance().window?.actor).toBe('target');
    expect(target(battle)).toMatchObject({ toughness: 30, turns: 2 });
    expect(battle.snapshot().modifiers.find(({ id }) => id === 'clock')?.lifetime?.turns).toBe(1);
    expect(battle.history().filter(({ kind, label }) => kind === 'turnStarted' && label === 'target').map(({ av }) => av))
      .toEqual([31.25, 93.75]);
    expect(damage(battle).at(-1)?.result).toMatchObject({ kind: 'frozen', mitigation: { toughnessMultiplier: 1 } });
  });

  it('冻结跳过主动行动后，同回合普通拉条可独立作用于下一代', () => {
    const defender = entity('target', 'enemy', { toughness: 30, weaknesses: ['ice'], initialAgRatio: 0 });
    const definition = scenario([strike('ice', [{ toughness: 30 }])], defender, entity('ally', 'ally', { natural: false }));
    const battle = new BattleRuntime({
      ...definition, profiles: definition.profiles.map((profile) => profile.id !== 'ally' ? profile : {
        ...profile, listeners: () => [{ kind: 'actionSkipped', run: ({ actor }) => actor === 'target' ?
          [{ kind: 'advanceBatch', targets: [{ entity: 'target', ratio: 0.1 }] }] : [] }],
      }),
    });
    battle.advance();
    const adjustments = battle.history().filter(({ label }) => label === 'timelineAdjusted');
    expect(adjustments.map(({ detail }) => detail)).toMatchObject([
      { reason: 'base', amount: 2500 }, { reason: 'thawAdvance', amount: -5000 }, { reason: 'advanceBatch', amount: -1000 },
    ]);
    const starts = battle.history().filter(({ kind }) => kind === 'turnStarted');
    expect(starts.map(({ av }) => av)).toEqual([31.25, 81.25]);
    expect(adjustments[1]!.context.turn).toBe(adjustments[2]!.context.turn);
    expect(battle.snapshot().entities.find(({ definition }) => definition.id === 'target')?.turns).toBe(2);
  });

  it('recomputes ongoing DoT against recovered toughness on the following turn', () => {
    const defender = entity('target', 'enemy', { toughness: 30, weaknesses: ['fire'], initialAgRatio: 0 });
    const battle = new BattleRuntime(scenario([strike('fire', [{ toughness: 30 }])], defender,
      entity('ally', 'ally', { natural: false })));
    const first = battle.advance().window!;
    battle.submit(first.id, 'wait');
    battle.advance();
    expect(damage(battle).filter(({ result }) => result.kind === 'dot')
      .map(({ result }) => result.mitigation.toughnessMultiplier)).toEqual([1, 0.9]);
  });

  it('publishes the breaking and independent damage before notifying break and running the hit tail', () => {
    const definition = scenario([strike('quantum', [{
      toughness: 60, after: (view) => [{
        kind: 'counter', entity: 'target', key: 'tail-saw-break', set: true,
        amount: view.entities.find(({ definition }) => definition.id === 'target')?.counters['break-saw-entanglement'] ?? 0,
      }],
    }])]);
    const battle = new BattleRuntime({ ...definition, profiles: definition.profiles.map(profile => ({
      ...profile, listeners: () => profile.id === 'target' ? [{
        kind: 'toughnessBroken', run: (event, view) => [{
          kind: 'counter', entity: 'target', key: 'break-saw-entanglement', set: true,
          amount: Number(view.modifiers.some(({ holder, key }) => holder === event.target && key === 'weakness-break:quantum')),
        }],
      }] : [],
    })) });
    battle.advance();
    const [direct, independent] = damage(battle);
    const notice = battle.history().find(({ kind, label }) => kind === 'event' && label === 'toughnessBroken');
    expect(independent).toMatchObject({ kind: 'break', origin: { cause: direct?.id } });
    expect(notice).toMatchObject({ cause: independent?.id, detail: { damageId: independent?.id } });
    expect(target(battle).counters['tail-saw-break']).toBe(1);
  });

  it('processes phase-one statuses in application order and stops on the first lethal tick', () => {
    const enemy = entity('target', 'enemy');
    const defender = { ...enemy, toughness: 30, weaknesses: ['ice'] as const, initialAgRatio: 0,
      stats: { ...enemy.stats, hp: { mode: 'split' as const, white: 2300, convertible: 2300, converted: 0 } } };
    const battle = new BattleRuntime(scenario([
      strike('ice', [{ toughness: 30 }]),
      { kind: 'compute', run: view => {
        const freeze = view.modifiers.find(({ breakEffect }) => breakEffect?.element === 'ice');
        if (!freeze?.breakEffect) throw new Error('测试缺少冻结状态');
        return [{ kind: 'modifier', modifier: {
          ...freeze, id: 'test:burn', key: 'weakness-break:fire', name: '灼烧', blocksAction: false,
          breakEffect: { ...freeze.breakEffect, element: 'fire' },
        } }];
      } },
    ], defender, entity('ally', 'ally', { natural: false })));
    expect(battle.advance().status).toBe('waveCleared');
    expect(damage(battle).map(({ result }) => result.kind)).toEqual(['skill', 'direct', 'frozen']);
    expect(target(battle)).toMatchObject({ hp: 0, toughness: 0 });
  });

  it('applies Imprisonment delay and stat contribution before the normal turn recovers', () => {
    const ally = entity('ally', 'ally', { natural: false });
    const attacker = { ...ally, stats: { ...ally.stats, break_dmg: { mode: 'total' as const, effective: 1 } } };
    const defender = entity('target', 'enemy', { toughness: 30, weaknesses: ['imaginary'], initialAgRatio: 0 });
    const battle = new BattleRuntime(scenario([strike('imaginary', [{ toughness: 30 }])], defender, attacker));
    for (let i = 0; i < 100 && !battle.snapshot().modifiers.some(({ key }) => key === 'weakness-break:imaginary'); i++)
      battle.step();
    expect(target(battle).ag).toBe(8500);
    expect(battle.inspect('target').find(({ effective }) => effective.ref.stat === 'spd')?.effective.value).toBe(72);
    expect(battle.advance().window?.actor).toBe('target');
    expect(target(battle)).toMatchObject({ toughness: 30, turns: 1 });
    expect(battle.snapshot().modifiers).toHaveLength(0);
    expect(damage(battle).map(({ result }) => result.kind)).toEqual(['skill', 'direct']);
  });

  it('retains the committed break delay when Freeze is removed before the natural opportunity', () => {
    const defender = entity('target', 'enemy', { toughness: 30, weaknesses: ['ice'], initialAgRatio: 0 });
    const battle = new BattleRuntime(scenario([
      strike('ice', [{ toughness: 30 }]),
      { kind: 'compute', run: view => view.modifiers.filter(({ breakEffect }) => breakEffect?.element === 'ice')
        .map(({ id }) => ({ kind: 'removeModifier', id, reason: 'dispel' })) },
    ], defender, entity('ally', 'ally', { natural: false })));
    expect(battle.advance().window?.actor).toBe('target');
    expect(battle.snapshot().av).toBe(31.25);
    expect(target(battle)).toMatchObject({ toughness: 30, turns: 1 });
    expect(damage(battle).map(({ result }) => result.kind)).toEqual(['skill', 'direct']);
  });
});

it('resolves elation from the effective punchline and excludes ordinary and break boosts', () => {
  const base = entity('ally', 'ally');
  const total = (effective: number) => ({ mode: 'total' as const, effective });
  const attacker = { ...base, stats: { ...base.stats, elation_dmg: total(0.1), merrymake: total(0.2),
    all_dmg: total(10), break_dmg: total(10), break_boost: total(10) } };
  const battle = new BattleRuntime(scenario([{ kind: 'attack', attack: {
    actor: 'ally', label: '欢愉', element: 'quantum', category: 'extra', hits: [{
      targets: ['target'], crit: false, elation: { skillMultiplier: 2, effectivePunchline: 20 },
    }],
  } }], undefined, attacker));
  battle.advance();
  expect(damage(battle)[0]).toMatchObject({ kind: 'elation', result: {
    damage: expect.closeTo(7535.107 * 2 * 1.1 * 1.2 * 18 / 13 * 0.5 * 0.9, 7),
  } });
});

describe('分层韧性与动态弱点', () => {
  const layer = { kind: 'extraToughness', entity: 'target', layer: {
    source: 'ally', maximum: 30, remaining: 30, overflow: 'discard', recovery: 'restore', onBreak: 'damageOnly',
  } } as const;
  it('同一段击破两条韧性时，两次状态共用削韧来源但具有独立实例', () => {
    const both = { ...layer, layer: { ...layer.layer, overflow: 'carry', onBreak: 'standard' } } as const;
    const battle = new BattleRuntime(scenario([both, strike('fire', [{ toughness: 90 }])],
      entity('target', 'enemy', { toughness: 60, weaknesses: ['fire'] })));
    const snapshot = battle.advance();
    expect(snapshot.diagnostic).toBeUndefined();
    expect(snapshot.modifiers.filter(m => m.key === 'weakness-break:fire')).toMatchObject([
      { breakEffect: { layer: 'extra' } },
    ]);
    expect(damage(battle).filter(h => h.kind === 'break')).toHaveLength(2);
  });
  it('虚拟条保留已击破状态，二次击破读取原始最大韧性且不重复基础推条', () => {
    const battle = new BattleRuntime(scenario([layer, strike('fire', [{ toughness: 70 }, { toughness: 30 }])],
      entity('target', 'enemy', { toughness: 60, weaknesses: ['fire'] })));
    battle.advance();
    const hits = damage(battle);
    expect(hits.map(h => h.result.mitigation.toughnessMultiplier)).toEqual([0.9, 0.9, 1, 1]);
    expect(hits[2]).toMatchObject({ toughness: { extraApplied: 30, applied: 0, brokenBefore: true } });
    expect(hits[3]).toMatchObject({ origin: { layer: 'extra' }, result: { maxToughnessMultiplier: 1 } });
    expect(target(battle)).toMatchObject({ weaknessBroken: true, extraToughness: { remaining: 0 } });
    expect(battle.history().filter(e => e.label === 'toughnessBroken')).toHaveLength(2);
  });
  it('显式选择跨条策略，未知跨条时停止', () => {
    for (const overflow of ['carry', 'unresolved'] as const) {
      const battle = new BattleRuntime(scenario([{ ...layer, layer: { ...layer.layer, overflow } },
        strike('quantum', [{ toughness: 70 }])]));
      const snapshot = battle.advance();
      if (overflow === 'carry') expect(target(battle).extraToughness?.remaining).toBe(20);
      else expect(snapshot.status).toBe('blocked');
    }
  });
  it('植入按实例移除且不改变抗性，固定削韧不读取效率', () => {
    const implant = (id: string): Step => ({ kind: 'modifier', modifier: { id, key: id, holder: 'target', name: id,
      source: 'ally', implant: 'fire' } });
    const fixed = strike('fire', [{ toughness: 10, fixedToughness: true }]);
    const battle = new BattleRuntime(scenario([implant('a'), implant('b'), fixed,
      { kind: 'removeModifier', id: 'a', reason: 'test' }, fixed, { kind: 'removeModifier', id: 'b', reason: 'test' }, fixed],
    entity('target', 'enemy', { toughness: 60, resistances: { fire: 0.3 } }),
    entity('ally', 'ally', { stats: { ...entity('ally', 'ally').stats, break_efficiency: { mode: 'total', effective: 1 } } })));
    battle.advance();
    expect(damage(battle).map(h => [h.toughnessAfter, h.result.resistance.effective])).toEqual([[50, 0.3], [40, 0.3], [40, 0.3]]);
  });
});
