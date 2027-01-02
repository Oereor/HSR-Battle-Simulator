import { describe, expect, it } from 'vitest';
import { acceptancePreset, assemble, BattleRuntime, exportPortableReplay, restorePortableReplay, stageCatalog } from '../../src/index.js';
import { advanceSolver, applySolverAction } from '../../src/battle/solver-driver.js';
import type { BattleDamageTrace, BattleDefinition, EntityDefinition, Skill, Step } from '../../src/battle/types.js';

const party = acceptancePreset('acheron-moc').configuration.party;

function session(stage: number, quadrant?: number) {
  const result = assemble({ stage, party, seed: 1, ...(quadrant === undefined ? {} : { quadrant }) });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

describe('v4.8 喜笑与悲泣', () => {
  it.each([
    [30512011, undefined, 95, 900],
    [30512021, 3033060, 100, 900],
    [30512022, 3033096, 120, 500],
  ])('assembles and replays Stage %d in the same normal entry point', (stageId, quadrant, level, limitAV) => {
    const battle = session(stageId, quadrant);
    expect(battle.identity.game).toBe('4.8.0');
    expect(battle.identity.engine).toBe('arbitration-node-6/stable-av-1/portable-1');
    expect(battle.stage.occurrences.every(occurrence => occurrence.data.level === level)).toBe(true);
    for (let input = 0; input < 5; input++) {
      const next = advanceSolver(battle.runtime);
      if (next.kind === 'terminal') break;
      if (next.kind !== 'decision') throw new Error(JSON.stringify(next));
      const action = next.actions.find(item => item.kind === 'choose') ?? next.actions[0]!;
      applySolverAction(battle.runtime, action);
    }
    const snapshot = battle.runtime.advance();
    expect(snapshot.status).not.toBe('blocked');
    expect(snapshot.gameTimer?.limitAV).toBe(limitAV);
    const replay = exportPortableReplay(battle);
    expect(replay.configuration.quadrant).toBe(quadrant);
    expect(restorePortableReplay(replay).runtime.snapshot()).toEqual(snapshot);
  });

  it('requires a single supported quadrant on Kings and rejects a quadrant on Knight I', () => {
    for (const [stage, quadrant] of [[30512021, undefined], [30512022, 3033052], [30512011, 3033060]] as const) {
      const result = assemble({ stage, party, ...(quadrant === undefined ? {} : { quadrant }) });
      expect(result).toMatchObject({ ok: false, diagnostics: [{ code: 'STAGE_QUADRANT' }] });
    }
    const first = session(30512021, 3033060);
    const second = session(30512021, 3033066);
    expect(first.definition.inputKey).not.toBe(second.definition.inputKey);
    expect(() => restorePortableReplay({ ...exportPortableReplay(first), configuration: second.configuration })).toThrow();
  });

  it('binds the correct level, phase life bars and provenance to each King variant', () => {
    const [, normal, hard] = [30512011, 30512021, 30512022].map(stageCatalog.lookup);
    if (!normal?.ok || !hard?.ok) throw new Error('Missing King nodes');
    const boss = (stage: typeof normal.value) => stage.occurrences.find(occurrence => occurrence.monsterId === 503501202)!;
    expect(normal.value.effects?.map(effect => effect.id)).toEqual([3033093, 3033051]);
    expect(hard.value.effects?.map(effect => effect.id)).toEqual([3033094, 3033052, 3033072]);
    expect(boss(normal.value).data.skills[503501210]?.params).toEqual([0.77, 1, 1, 3, 1]);
    expect(boss(normal.value).data.phases?.map(phase => phase.hp)).toEqual([
      25851234.952984996, 25851234.952984996, 60750402.139514744,
    ]);
    expect(boss(hard.value).data.phases?.map(phase => phase.hp)).toEqual([
      133425726.03679939, 133425726.03679939, 313550456.18647856,
    ]);
    expect(boss(hard.value).context.eliteGroupSource).toContain('/EliteGroup.json#');
    expect(boss(normal.value).context.eliteGroupSource).toContain('/InfiniteEliteGroup.json#');
  });

  it('recovers within King phase two without opening another wave or reinitializing the clock', () => {
    const battle = session(30512021, 3033066);
    const boss = battle.definition.entities.find(entity => entity.monsterId === 503501202)!;
    const ally = battle.definition.entities.find(entity => entity.team === 'ally')!;
    const lethal = { kind: 'fixedDamage' as const, amount: 100_000_000, source: ally.id, target: boss.id };
    const opening = [...battle.definition.opening, lethal];
    const runtime = new BattleRuntime({ ...battle.definition, opening });
    const snapshot = runtime.advance();
    const state = snapshot.entities.find(entity => entity.definition.id === boss.id)!;
    expect(snapshot).toMatchObject({ wave: 1, cycle: 0 });
    expect(state.phase).toBe(2);
    expect(snapshot.modifiers.find(modifier => modifier.key === 'king-gluttony')?.repeatRecovery).toMatchObject({
      phase: 2, single: 1, multiple: 1, normal: 1, elation: 3,
    });
    expect(snapshot.entities.filter(entity => entity.definition.name === '贪欢时刻')).toHaveLength(1);
  });
});

it('prioritizes Sanction Mode and sets the delayed Aurumaton ready for Blade followed by Fetter', () => {
  const assembled = assemble({ stage: 30512011, party: [party[0]!], seed: 1 });
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.diagnostics));
  const { definition } = assembled.value;
  const caster = definition.entities.find(unit => unit.team === 'ally')!;
  const aurumaton = definition.entities.find(unit => unit.monsterId === 2013010)!;
  const skillCount = 'test-sanction-actions';
  const strike: Step = { kind: 'attack', attack: { actor: caster.id, label: 'Build sanction', category: 'skill', element: 'fire',
    hits: [{ targets: [aurumaton.id], flat: 1, crit: false }],
  } };
  const runtime = new BattleRuntime({ ...definition, entities: definition.entities.map(unit => unit.id === caster.id ? {
    ...unit, profile: 'sanction-test', natural: true, stats: { ...unit.stats, hp: { mode: 'total', effective: 1_000_000 },
      spd: { mode: 'split', white: 1000, convertible: 1000, converted: 0 } },
  } : unit.id !== aurumaton.id ? { ...unit, natural: false } : unit), profiles: [...definition.profiles, {
    id: 'sanction-test', skills: [{ id: 'attack', name: 'Build sanction', category: 'skill', plan: view => {
      const count = (view.entities.find(unit => unit.definition.id === caster.id)?.counters[skillCount] ?? 0) + 1;
      return [{ kind: 'counter', entity: caster.id, key: skillCount, amount: 1 },
        ...(count === 3 ? [{ kind: 'choose' as const, label: 'Third sanction point', input: 'player' as const,
          options: () => [{ id: 'proceed', label: 'Proceed' }], select: () => [strike],
        }] : [strike])];
    } }, { id: 'ultimate', name: 'Queued ultimate', category: 'ultimate',
      legal: view => view.entities.some(unit => unit.definition.id === caster.id && unit.counters[skillCount] === 3),
      plan: () => [{ kind: 'clearCounter', entity: caster.id, key: skillCount }],
    }],
  }], opening: [...definition.opening, { kind: 'advanceBatch', targets: [{ entity: aurumaton.id, ratio: -2 }] }] });
  for (let i = 0; i < 3; i++) {
    const snapshot = runtime.advance();
    expect(snapshot.window?.actor).toBe(caster.id);
    runtime.submit(snapshot.window!.id, 'attack');
  }
  const reservation = runtime.advance().window!;
  expect(reservation.label).toBe('Third sanction point');
  runtime.queueUltimate(caster.id, 'ultimate', reservation.id);
  runtime.submit(reservation.id, 'proceed');
  runtime.advance();
  const history = runtime.history();
  const starts = history.filter(entry => entry.kind === 'requestStarted').map(entry => entry.label);
  expect(starts.slice(0, 2)).toEqual(['奉辞罚罪', caster.name + ' · Queued ultimate']);
  const skills = history.filter(entry => entry.kind === 'event' && entry.label === 'skillStarted' &&
    (entry.detail as { readonly actor?: string }).actor === aurumaton.id);
  expect(skills.slice(0, 2).map(entry => ({
    av: entry.av, action: entry.context.actionKind, skill: (entry.detail as { readonly skill?: string }).skill,
  }))).toEqual([
    { av: 30, action: 'natural', skill: '201301003' },
    { av: 30, action: 'extraAction', skill: '201301004' },
  ]);
});

describe('King captive execution', () => {
  it('captures on the second action and leaves a rescue window until the next natural turn', () => {
    const battle = assemble({ stage: 30512021, party: party.slice(0, 2), quadrant: 3033066, seed: 1 });
    if (!battle.ok) throw new Error(JSON.stringify(battle.diagnostics));
    const { definition } = battle.value;
    const boss = definition.entities.find(unit => unit.monsterId === 503501202)!;
    const fixture: BattleDefinition = {
      ...definition, entities: definition.entities.map(unit => unit.team === 'ally' ? {
        ...unit, profile: 'hold-position', stats: { ...unit.stats, hp: { mode: 'total', effective: 1_000_000 },
          spd: { mode: 'split', white: 350, convertible: 350, converted: 0 } },
      } : unit),
      profiles: [...definition.profiles, {
        id: 'hold-position', skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
      }],
    };
    const runtime = new BattleRuntime(fixture);
    let rescueWindow = false;
    for (let i = 0; i < 24; i++) {
      const state = runtime.advance();
      const skills = runtime.history().filter(entry => entry.kind === 'event' && entry.label === 'skillStarted' &&
        (entry.detail as { actor: string }).actor === boss.id);
      if (skills.length >= 3) {
        const captureAV = skills[0]!.av;
        expect(skills.slice(0, 3).map(row => [row.context.actionKind, (row.detail as { skill: string }).skill]))
          .toEqual([['natural', '503501201'], ['extraAction', '503501203'], ['natural', '503501204']]);
        expect(skills[1]!.av).toBe(captureAV);
        expect(skills[2]!.av).toBeGreaterThan(captureAV);
        expect(rescueWindow).toBe(true);
        expect(state.modifiers.some(m => m.key === 'king-captive' || m.key === 'king-hidden-hand')).toBe(false);
        expect(BattleRuntime.replay(fixture, runtime.exportReplay()).snapshot()).toEqual(state);
        return;
      }
      const window = state.window;
      if (!window) throw new Error(state.diagnostic ?? state.status);
      if (skills.length === 2 && window.kind === 'skill') {
        const captive = state.modifiers.find(m => m.key === 'king-captive');
        expect(captive).toBeDefined();
        expect(window.actor).not.toBe(captive!.holder);
        expect(state.modifiers.filter(m => m.key === 'king-hidden-hand')).toHaveLength(2);
        rescueWindow = true;
      }
      runtime.submit(window.id, window.options[0]!.id);
    }
    throw new Error('The King did not execute the captive on the next turn');
  });

  it('inserts the execution at the capture AV when the last free avatar is taken', () => {
    const battle = assemble({ stage: 30512021, party: [party[0]!], quadrant: 3033066, seed: 1 });
    if (!battle.ok) throw new Error(JSON.stringify(battle.diagnostics));
    const { definition } = battle.value;
    const caster = definition.entities.find(unit => unit.team === 'ally')!;
    const runtime = new BattleRuntime({ ...definition, entities: definition.entities.map(unit => unit.id === caster.id ? {
      ...unit, profile: 'hold-position', stats: { ...unit.stats, hp: { mode: 'total', effective: 1_000_000 } },
    } : unit), profiles: [...definition.profiles, {
      id: 'hold-position', skills: [{ id: 'wait', name: 'Wait', category: 'basic', plan: () => [] }],
    }] });
    for (let i = 0; i < 12; i++) {
      const snapshot = runtime.advance();
      const trace = runtime.history();
      const capture = trace.find(entry => entry.kind === 'event' && entry.label === 'skillStarted' &&
        (entry.detail as { readonly skill?: string }).skill === '503501203');
      const execution = trace.find(entry => entry.kind === 'damage' && entry.label === '死亡，妙手空空');
      if (capture && execution) {
        expect(execution.av).toBe(capture.av);
        expect(execution.context.actionKind).toBe('ability');
        expect((execution.detail as BattleDamageTrace).target).toBe(caster.id);
        return;
      }
      if (!snapshot.window) throw new Error(snapshot.diagnostic ?? snapshot.status);
      runtime.submit(snapshot.window.id, snapshot.window.options[0]!.id);
    }
    throw new Error('The last captive was not executed');
  });
});


function phaseThree(stage: number, extraSkills: (caster: EntityDefinition, boss: EntityDefinition) => readonly Skill[]) {
  const battle = session(stage, 3033066);
  const boss = battle.definition.entities.find(unit => unit.monsterId === 503501202)!;
  const caster = battle.definition.entities.find(unit => unit.team === 'ally')!;
  const lethal = { kind: 'fixedDamage' as const, amount: 1_000_000_000, source: caster.id, target: boss.id };
  const profile = { id: 'phase-test-player', skills: [{
    id: 'deplete', name: 'Deplete the current bar', category: 'skill' as const, plan: () => [lethal],
  }, {
    id: 'wait', name: 'Wait', category: 'skill' as const, plan: () => [],
  }, ...extraSkills(caster, boss)] };
  const definition: BattleDefinition = { ...battle.definition, profiles: [...battle.definition.profiles, profile],
    entities: battle.definition.entities.map(definition => definition.id === caster.id ? {
      ...definition, profile: profile.id, natural: true, stats: {
        ...definition.stats, hp: { mode: 'total', effective: 1_000_000 },
        spd: { mode: 'split', white: 2000, convertible: 2000, converted: 0 },
      },
    } : definition.team === 'ally' ? { ...definition, natural: false } : definition),
    opening: [...battle.definition.opening, lethal],
  };
  const runtime = new BattleRuntime(definition);
  const nextPlayer = () => {
    let snapshot = runtime.advance();
    for (let i = 0; i < 10 && snapshot.window && snapshot.window.actor !== caster.id; i++) {
      const { id, options } = snapshot.window;
      runtime.submit(id, (options.find(option => option.id === 'give-up') ?? options[0])!.id);
      snapshot = runtime.advance();
    }
    return snapshot;
  };
  let snapshot = nextPlayer();
  for (let i = 0; i < 4; i++) {
    expect(snapshot.window?.actor).toBe(caster.id);
    runtime.submit(snapshot.window!.id, 'deplete');
    snapshot = nextPlayer();
  }
  expect(snapshot.entities.find(unit => unit.definition.id === boss.id)?.phase).toBe(3);
  return { runtime, definition, caster, boss, snapshot, nextPlayer };
}

describe('King phase-three assistance', () => {
  it.each([30512021, 30512022])('charges and releases the manual assist in Stage %d', stage => {
    const hard = stage === 30512022;
    const { runtime, definition, boss, caster, nextPlayer, snapshot: entry } = phaseThree(stage, (caster, boss) => hard ? [{
      id: 'reduce-armor', name: 'Reduce armor', category: 'skill',
      plan: (): Step[] => Array.from({ length: 12 }, () => ({ kind: 'attack', attack: {
        actor: caster.id, category: 'skill', label: 'Reduce armor', element: 'fire',
        hits: [{ targets: [boss.id], flat: 100, crit: false }],
      } })),
    }] : []);
    let snapshot = entry;
    const assist = snapshot.entities.find(unit => unit.definition.name === '超银河欢愉魔术秀')!;
    expect(assist.energy).toBe(0);
    expect(runtime.ultimateOptions().some(option => option.actor === assist.definition.id)).toBe(false);
    const armor = (state: typeof snapshot) => state.modifiers.find(modifier =>
      modifier.key === 'stage-effect/3033072' && modifier.holder === boss.id)?.stacks;
    if (hard) {
      expect(armor(snapshot)).toBe(20);
      runtime.submit(snapshot.window!.id, 'reduce-armor');
      snapshot = nextPlayer();
      expect(armor(snapshot)).toBe(8);
    }
    for (let i = 0; i < 16 && !runtime.ultimateOptions().some(option => option.actor === assist.definition.id); i++) {
      if (snapshot.status === 'blocked') throw new Error(snapshot.diagnostic);
      expect({ status: snapshot.status, actor: snapshot.window?.actor, reason: runtime.nodeResult().status })
        .toEqual({ status: 'waiting', actor: caster.id, reason: 'pending' });
      runtime.submit(snapshot.window!.id, 'wait');
      snapshot = nextPlayer();
    }
    const option = runtime.ultimateOptions().find(item => item.actor === assist.definition.id)!;
    expect(option?.skill).toBe('6005101');
    runtime.queueUltimate(option.actor, option.skill, snapshot.window!.id);
    let resolved = runtime.advance();
    if (resolved.window?.kind === 'postAction' && resolved.window.id === snapshot.window!.id) {
      runtime.submit(resolved.window.id, resolved.window.options[0]!.id);
      resolved = runtime.advance();
    }
    if (resolved.status === 'blocked') throw new Error(resolved.diagnostic);
    expect(resolved.entities.find(unit => unit.definition.id === assist.definition.id)?.energy).toBe(0);
    expect(Object.values(resolved.fieldResources ?? {})).toContain(66);
    const hits = runtime.history().filter(entry => entry.kind === 'damage' && entry.context.actor === option.actor);
    expect(hits).toHaveLength(8);
    if (hard) {
      expect(hits.map(hit => Math.round((hit.detail as BattleDamageTrace).result.damage))).toEqual(Array(8).fill(1_567_752));
      expect(armor(resolved)).toBe(7);
    }
    expect(BattleRuntime.replay(definition, runtime.exportReplay()).snapshot()).toEqual(resolved);
  });
});

it('runs the two-hit attack to completion and then King retribution before an already queued ultimate', () => {
  const ready = 'test-ultimate-ready';
  const { runtime, definition, caster, snapshot } = phaseThree(30512021, (caster, boss) => [{
    id: 'trigger', name: 'Threshold attack', category: 'skill', plan: view => [
      { kind: 'counter', entity: caster.id, key: ready, amount: 1 },
      { kind: 'choose', label: 'Threshold attack', input: 'player',
        options: () => [{ id: 'proceed', label: 'Proceed' }], select: () => [{
          kind: 'attack', attack: { actor: caster.id, label: 'Threshold attack', category: 'skill', element: 'quantum',
            hits: [0.4 * view.entities.find(unit => unit.definition.id === boss.id)!.maxHp, 1].map(flat =>
              ({ targets: [boss.id], flat, crit: false, baseDamageOnly: true })),
          },
        }],
      },
    ],
  }, {
    id: 'queued-ultimate', name: 'Queued ultimate', category: 'ultimate',
    legal: view => view.entities.some(unit => unit.definition.id === caster.id && unit.counters[ready] === 1),
    plan: () => [{ kind: 'clearCounter', entity: caster.id, key: ready }],
  }]);
  runtime.submit(snapshot.window!.id, 'trigger');
  const reservation = runtime.advance().window!;
  expect(reservation.ultimate).toBe('queue');
  runtime.queueUltimate(caster.id, 'queued-ultimate', reservation.id);
  runtime.submit(reservation.id, 'proceed');
  const settled = runtime.advance();
  expect(settled.diagnostic).toBeUndefined();

  const history = runtime.history();
  const damage = history.filter(entry => entry.kind === 'damage' && entry.label === 'Threshold attack');
  const inserted = history.find(entry => entry.kind === 'requestStarted' && entry.label === '为死而生的啼哭')!;
  const ultimate = history.find(entry => entry.kind === 'requestStarted' && entry.label.endsWith(' · Queued ultimate'))!;
  const enqueuedAt = (request: string) => history.find(entry => entry.kind === 'event' && entry.label === 'requestEnqueued' &&
    (entry.detail as { readonly request?: string }).request === request)!.sequence;
  expect(damage).toHaveLength(2);
  const insertedQueued = enqueuedAt(inserted.cause);
  expect(enqueuedAt(ultimate.cause)).toBeLessThan(insertedQueued);
  expect(insertedQueued).toBeLessThan(damage[1]!.sequence);
  expect(damage[1]!.sequence).toBeLessThan(inserted.sequence);
  expect(inserted.sequence).toBeLessThan(ultimate.sequence);
  expect([inserted.av, ultimate.av]).toEqual([damage[1]!.av, damage[1]!.av]);
  expect(BattleRuntime.replay(definition, runtime.exportReplay()).snapshot()).toEqual(settled);
});
