import { continuePostActions } from '../fixtures/battle-input.js';
import { describe, expect, it } from 'vitest';
import { skillEligible } from '../../src/battle/eligibility.js';
import { formationTargets } from '../../src/battle/formation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { Attack, BattleDefinition, Effect, EntityDefinition, EntityProfile, Fact, Request, Step } from '../../src/battle/types.js';

function actor(id: string, team: EntityDefinition['team'], natural = false): EntityDefinition {
  const stat = (white: number) => ({ white, mode: 'split' as const, convertible: white, converted: 0 });
  return {
    id, name: id, profile: id, team, natural, slot: 1, level: 80, energyMax: 100, initialEnergy: 100,
    stats: {
      hp: stat(1000), def: stat(500), spd: stat(100),
      crit_rate: { mode: 'total', effective: 0.5 }, crit_dmg: { mode: 'total', effective: 0.5 },
    },
  };
}

function enqueue(kind: Request['kind'], label: string, overrides: Partial<Request> = {}): Effect {
  return { kind: 'enqueue', request: { actor: 'ally', kind, label, steps: [], ...overrides } };
}

function attack(category: Attack['category'], label: string, crit?: false): Step {
  return { kind: 'attack', attack: { actor: 'ally', category, label, element: 'quantum',
    hits: [{ targets: ['enemy'], flat: 20, ...(crit === undefined ? {} : { crit }) }] } };
}

function scenario(opening: readonly Step[], listeners?: EntityProfile['listeners']): BattleDefinition {
  const entities = [actor('ally', 'ally', true), actor('other', 'ally'), actor('enemy', 'enemy')];
  return {
    id: 'scheduler-fixture', version: '1', entities, opening, points: 0, pointLimit: 5,
    profiles: entities.map(({ id }) => ({ id, ...(id === 'ally' && listeners ? { listeners } : {}), skills: [
      { id: 'basic', category: 'basic', name: 'Wait', plan: () => [] },
      { id: 'ultimate', category: 'ultimate', name: 'Ultimate', energyCost: 100,
        targets: () => [{ id: 'enemy', label: 'enemy' }], plan: () => [] },
    ] })),
  };
}

describe('battle scheduler', () => {
  it.each([false, 'ability', 'followUp'] as const)('settles phase depletion before inputs and queued actions (independent enemy: %s)', independent => {
    const entities = [actor('ally', 'ally', true), { ...actor('boss', 'enemy'), phaseHp: [1000],
      toughness: 60, occupiesFormation: false, selectable: false },
      { ...actor('proxy', 'enemy'), hpOwner: 'boss' }, { ...actor('retinue', 'enemy'), summoner: 'boss' },
      actor('mortal', 'enemy'), ...(independent ? [actor('independent', 'enemy')] : [])];
    const unexpected = (): Effect[] => [{ kind: 'unsupported', reason: 'A zero-HP entity ran an unrelated listener' }];
    const standard = { id: 'ordinary', name: 'Ordinary', category: 'skill' as const, plan: () => [] };
    const definition: BattleDefinition = {
      id: 'phase-scheduler', version: '1', entities, opening: [], points: 0, pointLimit: 5,
      profiles: [{ id: 'ally', skills: [
        { id: 'deplete', name: 'Deplete phase', category: 'basic', plan: () => [
          enqueue('followUp', 'Retinue action', { actor: 'retinue', phase: 'actionEnd' }),
          ...(independent ? [enqueue(independent, 'Independent reaction', { actor: 'independent',
            priority: 'reaction', phase: 'actionEnd' })] : []),
          { kind: 'attack', attack: { actor: 'ally', label: 'Deplete phase', category: 'basic', element: 'quantum',
            hits: [{ targets: ['mortal', 'boss', 'proxy'], flat: 10000, crit: false }] } },
        ] },
        { id: 'ultimate', name: 'Ultimate', category: 'ultimate', energyCost: 100,
          targets: view => formationTargets(view.entities, 'enemy', 'leftToRight')
            .map(e => ({ id: e.definition.id, label: e.definition.name })), plan: () => [] },
      ] }, { id: 'boss', skills: [standard], listeners: () => [{ kind: 'phaseDepleted', run: (event, view) => {
        expect(event.target).toBe('boss');
        const boss = view.entities.find(e => e.definition.id === 'boss')!;
        expect(boss).toMatchObject({ hp: 0, lifecycle: 'limbo' });
        expect(skillEligible(view, boss, standard)).toBe(false);
        return [
          { kind: 'depart', entity: 'retinue', reason: 'phaseCleanup' },
        ];
      } }, { kind: 'attackEnded', run: (_event, view) =>
        view.entities.find(e => e.definition.id === 'boss')?.hp === 0 ? unexpected() : [],
      }] }, { id: 'retinue', skills: [], listeners: () => [{ kind: 'entityDeparted', run: event =>
        event.target === 'retinue' ? [{ kind: 'counter', entity: 'ally', key: 'cleanup', amount: 1 }] : [],
      }] }, { id: 'mortal', skills: [], listeners: () => [
        { kind: 'phaseDepleted', run: unexpected }, { kind: 'attackEnded', run: unexpected },
      ] }, ...entities.filter(e => e.id === 'proxy' || e.id === 'independent').map(e => ({ id: e.id, skills: [] }))],
    };
    const battle = new BattleRuntime(definition, { seed: 9 });
    battle.submit(battle.advance().window!.id, 'deplete');
    let interim = battle.snapshot();
    while (interim.status === 'running' && !interim.requests.some(r => r.priority === 'phaseChange')) interim = battle.step();
    const recovery = interim.requests.find(r => r.priority === 'phaseChange');
    expect(recovery).toMatchObject({ actor: 'boss', kind: 'ability', stage: 'queued', phase: 'actionEnd' });
    expect(interim.window).toBeUndefined();
    expect(interim.entities.find(e => e.definition.id === 'proxy')).toMatchObject({ hp: 0, lifecycle: 'limbo' });
    expect(formationTargets(interim.entities, 'enemy', 'leftToRight').map(e => e.definition.id))
      .toEqual(independent ? ['independent'] : []);
    const settled = battle.advance();
    expect(settled.diagnostic).toBeUndefined();
    const entity = (id: string) => settled.entities.find(e => e.definition.id === id);
    expect(entity('retinue')).toMatchObject({ hp: 0, lifecycle: 'departed' });
    expect(entity('ally')?.counters.cleanup).toBe(1);
    expect(entity('mortal')).toMatchObject({ hp: 0, lifecycle: 'dead' });
    for (const id of ['boss', 'proxy']) expect(entity(id)).toMatchObject({ phase: 2, hp: 1000, lifecycle: 'alive' });
    expect(settled.window?.kind).toBe('postAction');
    battle.queueUltimate('ally', 'ultimate', settled.window!.id);
    battle.submit(settled.window!.id, 'continue');
    const target = battle.advance().window!;
    expect(target.origin).toBe('ultimateTarget');
    expect(target.options.map(o => o.id)).toEqual(independent ? ['independent', 'proxy'] : ['proxy']);
    expect(() => battle.submit(target.id, 'retinue')).toThrow();
    battle.submit(target.id, 'proxy');
    const next = continuePostActions(battle);
    const history = battle.history();
    const events = (label: string, target: string) => history.filter(e => e.kind === 'event' &&
      e.label === label && (e.detail as Fact).target === target);
    expect(events('phaseDepleted', 'boss')).toHaveLength(1);
    expect(events('entityDied', 'boss')).toHaveLength(0);
    expect(events('entityDeparted', 'boss')).toHaveLength(0);
    expect(events('entityDied', 'mortal')).toHaveLength(1);
    expect(events('entityDied', 'retinue')).toHaveLength(0);
    expect(events('entityDeparted', 'retinue')).toHaveLength(1);
    expect(history).toContainEqual(expect.objectContaining({ kind: 'requestCancelled', label: 'Retinue action' }));
    expect(history).not.toContainEqual(expect.objectContaining({ kind: 'requestStarted', label: 'Retinue action' }));
    const activated = history.filter(e => e.kind === 'requestStarted' && e.cause === recovery!.id);
    expect(activated).toHaveLength(1);
    expect(history.find(e => e.kind === 'event' && e.label === 'skillStarted' &&
      (e.detail as Fact).request === recovery!.id)?.detail).toMatchObject({ actor: 'boss', target: 'boss' });
    expect(history.filter(e => e.kind === 'requestCompleted' && e.cause === recovery!.id)).toHaveLength(1);
    expect(activated[0]!.sequence).toBeGreaterThan(history.find(e => e.label === 'attackEnded')!.sequence);
    expect(history.find(e => e.kind === 'window' && e.label === settled.window!.label)!.sequence)
      .toBeGreaterThan(activated[0]!.sequence);
    if (independent) expect(history.find(e => e.kind === 'requestStarted' && e.label === 'Independent reaction')!.sequence)
      .toBeGreaterThan(history.find(e => e.kind === 'requestCompleted' && e.cause === recovery!.id)!.sequence);
    expect(events('entityDeparted', 'retinue')[0]!.sequence).toBeLessThan(activated[0]!.sequence);
    expect(history.some(e => e.label === 'waveClearing')).toBe(false);
    const restored = BattleRuntime.replay(definition, battle.exportReplay());
    expect(restored.snapshot()).toEqual(next);
    battle.submit(next.window!.id, 'deplete');
    const finalAction = battle.advance();
    expect(finalAction.entities.find(e => e.definition.id === 'boss')).toMatchObject({ hp: 0, lifecycle: 'dead' });
    expect(battle.history().filter(e => e.label === 'entityDied' && (e.detail as Fact).target === 'boss')).toHaveLength(1);
    expect(finalAction.status).toBe(independent ? 'waiting' : 'waveCleared');
  });

  it('ranks eligible requests by priority and FIFO, and keeps a targeting ultimate reserved', () => {
    const definition = scenario([attack('technique', 'Opening attack')], () => [{
      kind: 'attackEnded', run: (event) => {
        if (event.category === 'extra') return [enqueue('followUp', 'Nested follow-up')];
        return event.category !== 'technique' ? [] : [
          enqueue('recast', 'Recast'),
          enqueue('extra', 'Chained extra turn', { priority: 'chain', exclusive: true, steps: [attack('extra', 'Chained attack', false)] }),
          enqueue('followUp', 'Follow-up one'), enqueue('followUp', 'Follow-up two'),
          enqueue('ability', 'Action-end reaction', { phase: 'actionEnd', priority: 'reaction' }),
        ];
      },
    }]);
    const battle = new BattleRuntime(definition, { mode: 'observed' });
    const hit = battle.advance().window!;
    battle.queueUltimate('ally', 'ultimate', battle.snapshot().window?.id);
    battle.submit(hit.id, 'no');
    const targeting = continuePostActions(battle);
    expect(targeting.window?.origin).toBe('ultimateTarget');
    expect(targeting.requests).toContainEqual(expect.objectContaining({ kind: 'ultimate', actor: 'ally', stage: 'targeting' }));
    expect(targeting.entities.find(({ definition }) => definition.id === 'ally')?.energy).toBe(100);
    expect(battle.ultimateOptions().map(({ actor }) => actor)).toEqual(['other']);
    battle.queueUltimate('other', 'ultimate', battle.snapshot().window?.id);
    expect(battle.advance().window?.id).toBe(targeting.window?.id);
    battle.submit(targeting.window!.id, 'enemy');

    const later = continuePostActions(battle);
    expect(later.window).toMatchObject({ origin: 'ultimateTarget', actor: 'other' });
    battle.submit(later.window!.id, 'enemy');
    const next = continuePostActions(battle);
    expect(next.window?.origin).toBe('naturalSkill');
    expect(next.requests).toEqual([]);

    const history = battle.history();
    const starts = history.filter(({ kind }) => kind === 'requestStarted');
    expect(starts.map(({ label }) => label)).toEqual([
      'Follow-up one', 'Follow-up two', 'Action-end reaction', 'Chained extra turn', 'Nested follow-up',
      'ally · Ultimate', 'Recast', 'other · Ultimate',
    ]);
    expect(history.filter(({ kind }) => kind === 'requestCompleted').map(({ cause }) => cause)).toEqual(starts.map(({ cause }) => cause));
    const chain = starts.find(({ label }) => label === 'Chained extra turn')!.cause;
    expect(history.filter(({ kind, label }) => kind === 'event' && label.startsWith('extraTurn')).map(({ label, cause, detail }) =>
      [label, { cause, request: (detail as { request: string }).request }])).toEqual([
      ['extraTurnStarted', { cause: expect.any(String), request: chain }], ['extraTurnEnded', { cause: chain, request: chain }],
    ]);
    expect(next.entities.map(({ turns }) => turns)).toEqual([1, 0, 0]);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(history);
  });

  it('runs attached work within its own attack and defers unrelated requests through an exclusive subcall', () => {
    const definition = scenario([{ kind: 'call', label: 'Protected pair', exclusive: true, steps: [
      attack('technique', 'Copy'), attack('skill', 'Original', false),
    ] }], () => [{ kind: 'attackEnded', run: (event) => event.attack ? [
      enqueue('followUp', 'Follow-up'),
      enqueue('ability', 'Attached', { phase: { afterAttack: event.attack }, steps: [
        { kind: 'attack', attack: { actor: 'ally', category: 'extra', damageKind: 'additional',
          label: 'Attached', element: 'wind', hits: [{ targets: ['enemy'], flat: 10, crit: false }] } },
      ] }),
    ] : [] }]);
    const battle = new BattleRuntime(definition, { mode: 'observed' });
    const hit = battle.advance().window!;
    battle.queueUltimate('other', 'ultimate', battle.snapshot().window?.id);
    battle.submit(hit.id, 'no');
    expect(continuePostActions(battle).window).toMatchObject({ origin: 'ultimateTarget', actor: 'other' });
    const history = battle.history();
    expect(history.filter(({ kind }) => kind === 'damage' || kind === 'requestStarted').map(({ kind, label }) => [kind, label]))
      .toEqual([
        ['damage', 'Copy'], ['requestStarted', 'Attached'], ['damage', 'Attached'],
        ['damage', 'Original'], ['requestStarted', 'Attached'], ['damage', 'Attached'],
        ['requestStarted', 'Follow-up'], ['requestStarted', 'Follow-up'],
      ]);
  });

  it('keeps independent requests behind a logically continuing deferred attack during a reservation window', () => {
    const definition = scenario([
      enqueue('extra', 'Continuous action', { priority: 'chain', exclusive: false, steps: [
        enqueue('followUp', 'Independent follow-up'),
        { kind: 'attack', attack: { actor: 'ally', category: 'basic', label: 'Continuous segment', element: 'quantum',
          completion: 'action', hits: [{ targets: ['enemy'], flat: 20, crit: false }] } },
        { kind: 'choose', label: 'Continue sequence', input: 'player', ultimateWindow: 'interrupt',
          options: () => [{ id: 'continue', label: 'Continue' }], select: () => [{ kind: 'attack', attack: {
            actor: 'ally', category: 'basic', label: 'Final segment', element: 'quantum', completion: 'chainEnd',
            hits: [{ targets: ['enemy'], flat: 20, crit: false }],
          } }] },
      ] }),
    ]);
    const battle = new BattleRuntime(definition, { mode: 'observed' });
    const reservation = battle.advance().window!;
    expect(reservation.origin).toBe('chainTarget');
    expect(reservation.ultimate).toBe('queue');
    expect(battle.snapshot().actionOrder.pending).toContainEqual(expect.objectContaining({
      label: 'Independent follow-up', runnable: false, waiting: '执行保护中',
    }));

    battle.queueUltimate('ally', 'ultimate', reservation.id);
    battle.submit(reservation.id, 'continue');
    battle.advance();
    let history = battle.history();
    const positions = () => ({
      attackEnd: history.findIndex(({ kind, label }) => kind === 'event' && label === 'attackEnded'),
      followUpStart: history.findIndex(({ kind, label }) => kind === 'requestStarted' && label === 'Independent follow-up'),
    });
    for (let attempt = 0; attempt < 20 && (positions().attackEnd < 0 || positions().followUpStart < 0); attempt++) {
      const window = battle.snapshot().window;
      if (window) battle.submit(window.id, window.kind === 'postAction' ? 'continue' : window.options[0]!.id);
      battle.advance();
      history = battle.history();
    }
    const { attackEnd, followUpStart } = positions();

    expect(attackEnd).toBeGreaterThanOrEqual(0);
    expect(followUpStart).toBeGreaterThan(attackEnd);
    expect(history.filter(({ kind, label }) => kind === 'requestStarted' && label === 'Independent follow-up')).toHaveLength(1);
    const segmentAttackIds = history.filter(({ kind, label }) => kind === 'damage' &&
      (label === 'Continuous segment' || label === 'Final segment'))
      .map(({ detail }) => (detail as { attack: string }).attack);
    expect(segmentAttackIds).toHaveLength(2);
    expect(new Set(segmentAttackIds).size).toBe(1);
    expect(history.filter(({ kind, label }) => kind === 'event' && label === 'attackEnded')).toHaveLength(1);
    expect(history.filter(({ kind }) => kind === 'ultimateIntent')).toHaveLength(1);
    expect(history.findIndex(({ kind }) => kind === 'ultimateIntent')).toBeLessThan(attackEnd);
  });

  it('compares priority only among eligible requests at the same boundary', () => {
    const definition = scenario([
      enqueue('followUp', 'Ineligible reaction', { eligible: () => false }),
      enqueue('ability', 'Eligible standard request'),
    ]);
    const battle = new BattleRuntime(definition, { mode: 'observed' });
    continuePostActions(battle);
    const history = battle.history();
    const started = history.findIndex(({ kind, label }) => kind === 'requestStarted' && label === 'Eligible standard request');
    const cancelled = history.findIndex(({ kind, label }) => kind === 'requestCancelled' && label === 'Ineligible reaction');

    expect(started).toBeGreaterThanOrEqual(0);
    expect(cancelled).toBeGreaterThan(started);
    expect(history.filter(({ kind, label }) => kind === 'requestStarted' && label === 'Ineligible reaction')).toHaveLength(0);
  });

  it('cancels a request once and applies its cleanup without starting or spending its cost', () => {
    const definition = scenario([
      enqueue('followUp', 'Cancelled', { onCancel: [{ kind: 'points', amount: 1 }], steps: [{ kind: 'points', amount: 4 }] }),
      { kind: 'compute', run: (view) => {
        const id = view.requests[0]!.id;
        return [{ kind: 'cancelRequest', id, reason: 'expired' }, { kind: 'cancelRequest', id, reason: 'duplicate cancellation' }];
      } },
    ]);
    const battle = new BattleRuntime(definition);
    expect(battle.advance()).toMatchObject({ points: 1, requests: [] });
    expect(battle.history().filter(({ kind }) => kind === 'requestCancelled')).toHaveLength(1);
    expect(battle.history().some(({ kind }) => kind === 'requestStarted')).toBe(false);
  });

  it('closes the natural turn once after an inserted ultimate defeats the final enemy', () => {
    const definition = scenario([]);
    const battle = new BattleRuntime({
      ...definition, profiles: definition.profiles.map((profile) => ({ ...profile, skills: profile.skills.map((skill) =>
        skill.id === 'ultimate' ? { ...skill, plan: () => [{ kind: 'loseHp', source: 'ally', target: 'enemy', amount: 1000 }] } : skill),
      })),
    });
    expect(battle.advance().active).toBe('ally');
    battle.queueUltimate('ally', 'ultimate', battle.snapshot().window?.id);
    const target = battle.advance().window!;
    battle.submit(target.id, 'enemy');
    expect(battle.advance().status).toBe('waveCleared');
    expect(battle.snapshot().active).toBeUndefined();
    expect(battle.history().filter(({ kind }) => ['turnStarted', 'requestCompleted', 'turnEnded', 'waveCleared'].includes(kind))
      .map(({ kind }) => kind)).toEqual(['turnStarted', 'requestCompleted', 'turnEnded', 'waveCleared']);
  });
});
