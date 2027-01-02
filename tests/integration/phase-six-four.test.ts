import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { acceptancePreset, assemble, BattleRuntime, exportPortableReplay, restorePortableReplay,
  type BattleConfiguration, type BattleSession } from '../../src/index.js';
import { advanceSolver, applySolverAction } from '../../src/battle/solver-driver.js';
import phaseData from '../../src/battle/data/player-phase-six-four.json' with { type: 'json' };
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import type { Fact } from '../../src/battle/types.js';

const partyIds = [1408, 1414, 1313, 1303] as const;
const cones = [23044, 23051, 23034, 23019] as const;
const archer = acceptancePreset('archer-moc').configuration.party;
const acheron = acceptancePreset('acheron-moc').configuration.party;
const firefly = acceptancePreset('break-moc').configuration.party;
const relics = [archer[0]!.build.relics, acheron[1]!.build.relics, archer[1]!.build.relics, firefly[0]!.build.relics];

function configuration(stage: number, eidolon = 6): BattleConfiguration {
  const party = partyIds.map((avatarId, index) => {
    const form = phaseData.forms[`${avatarId}/0`];
    const traces = Object.entries(form.traces).map(([pointId, rows]) => ({ pointId,
      rawLevel: Math.min(rows.length, form.skills.some(skill => skill.key === 'basic' && 'point' in skill && skill.point === pointId) ? 6 : 10),
    }));
    const build: NormalizedCharacterBuild = { key: form.id, avatarId, form: 0, level: 80, promotion: 6, eidolon,
      traces, exRankIds: [], relics: relics[index]!, lightCone: { id: cones[index]!, level: 80, promotion: 6, rank: 5 } };
    return { slot: index + 1, build };
  });
  return { stage, seed: 1, worldLevel: 6, party, opening: {
    techniques: [{ actor: 'dan-heng-permansor-terrae' }, { actor: 'sunday' }, { actor: 'ruan-mei' }, { actor: 'phainon' }],
    initiation: { kind: 'technique', actor: 'phainon' },
  } };
}

function ready(config: BattleConfiguration): BattleSession {
  const result = assemble(config);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const unit = (battle: BattleRuntime, id: string) => battle.snapshot().entities.find(entity => entity.definition.id === id)!;
const facts = (battle: BattleRuntime) => battle.history().filter(entry => entry.kind === 'event').map(entry => entry.detail as Fact);

function play(session: BattleSession, budget = 100): void {
  const battle = session.runtime;
  for (let count = 0; count < budget; count++) {
    const next = advanceSolver(battle, { sample: 'windows' });
    if (next.kind === 'terminal') return;
    if (next.kind !== 'decision') throw new Error(next.reason);
    const state = battle.snapshot();
    const choose = (id: string) => next.actions.find(move => move.kind === 'choose' && move.selected === id);
    const ultimate = ['ruan-mei', 'dan-heng-permansor-terrae', 'sunday', 'phainon'].flatMap(id =>
      next.actions.filter(move => move.kind === 'ultimate' && move.actor === id))[0];
    const actor = state.window?.actor;
    const white = state.entities.find(entity => entity.definition.id === 'phainon')!;
    const target = state.window?.kind === 'target' ? choose('phainon') ?? next.actions.flatMap(move => {
      if (move.kind !== 'choose') return [];
      const candidate = state.entities.find(entity => entity.definition.team === 'enemy' && entity.definition.id === move.selected);
      return candidate ? [{ move, hp: candidate.hp }] : [];
    }).toSorted((a, b) => b.hp - a.hp)[0]?.move : undefined;
    const lowShield = state.modifiers.filter(m => m.holder === 'phainon').reduce((sum, m) => sum + (m.hpShield ?? 0), 0) < 600;
    const ruanMeiField = state.modifiers.some(m => m.source === 'ruan-mei' && m.holder === 'ruan-mei' && m.key.includes('skill'));
    const skills = actor === 'phainon' ? [...((white.counters['phainon/scourge'] ?? 0) >= 4 ? ['enhancedSkill2'] : []),
      'enhancedBasic', 'skill', 'basic'] : actor === 'sunday' || actor === 'ruan-mei' && !ruanMeiField && state.points >= 2 ||
      actor === 'dan-heng-permansor-terrae' && lowShield && state.points >= 3 ? ['skill', 'basic'] : ['basic'];
    const skill = state.window?.kind === 'skill' ? skills.map(choose).find(Boolean) : undefined;
    applySolverAction(battle, ultimate ?? target ?? skill ?? next.actions[0]!);
  }
}

it('clears an existing Memory of Chaos node with the four Phase 6.4 Profiles and verifies Portable Replay independently', () => {
  const session = ready(configuration(30127122));
  expect(session.identity.playerUpstream).toBe(phaseData.upstream);
  expect(session.identity.engine).toBe('endgame-node-12-profiles-6.4/stable-av-1/portable-1');
  play(session);
  const { runtime } = session;
  expect(runtime.snapshot().diagnostic).toBeUndefined();
  expect(runtime.nodeResult()).toMatchObject({ status: 'won', wavesCleared: 2 });
  const events = facts(runtime);
  expect(events.some(event => event.kind === 'entityTemporarilyDeparted')).toBe(true);
  expect(events.some(event => event.kind === 'entityReturned')).toBe(true);
  expect(events.some(event => event.kind === 'actionAssociationChanged')).toBe(true);
  expect(events.some(event => event.kind === 'toughnessRecoveryDelayed')).toBe(true);
  expect(runtime.inspectEntity('phainon').resources.some(resource => resource.name === '火种')).toBe(true);
  const replay = exportPortableReplay(session);
  const verified = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { readFileSync } from 'node:fs';
    import { restorePortableReplay, exportPortableReplay } from 'hsr-battle-simulator';
    process.stdout.write(JSON.stringify(exportPortableReplay(restorePortableReplay(JSON.parse(readFileSync(0, 'utf8'))))));
  `], { input: JSON.stringify(replay), encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024 });
  expect(verified.status, verified.stderr).toBe(0);
  expect(JSON.parse(verified.stdout)).toEqual(JSON.parse(JSON.stringify(replay)));
}, 60_000);

it('keeps the Arbitration clock and the independent transformation countdown in the same Replay', () => {
  const session = ready(configuration(30512011));
  expect(session.identity.engine).toBe('arbitration-node-6-profiles-6.4/stable-av-1/portable-1');
  play(session);
  const snapshot = session.runtime.snapshot();
  expect(snapshot.status, snapshot.diagnostic).not.toBe('blocked');
  expect(snapshot.gameTimer?.limitAV).toBe(900);
  expect(session.runtime.nodeResult()).toMatchObject({ status: 'won', wavesCleared: 2 });
  expect(snapshot.entities.some(entity => entity.definition.profile === 'phainon/realm-countdown')).toBe(true);
  expect(session.runtime.history().some(entry => entry.kind === 'requestStarted' && entry.label === '境界内行动')).toBe(true);
  expect(facts(session.runtime).some(event => event.kind === 'entityDied' && event.target?.startsWith('phainon/realm-countdown/'))).toBe(false);
  expect(restorePortableReplay(exportPortableReplay(session)).runtime.snapshot()).toEqual(snapshot);
}, 30_000);

it.each([[8, false, 9, 0], [8, true, 10, 0], [11, true, 12, 1]] as const)(
  'settles a targeted ultimate from %i Kindling with the recovery trace %s', (initial, recoveryTrace, kindling, overflow) => {
    const config = configuration(30127122, 0);
    const points = new Set(phaseData.forms['1408/0'].skills.flatMap(skill => 'point' in skill ? [skill.point] : []));
    if (recoveryTrace) points.add('1408102');
    const party = config.party.filter(member => member.build.avatarId === 1408 || member.build.avatarId === 1313)
      .map(member => member.build.avatarId === 1408
        ? { ...member, build: { ...member.build, traces: member.build.traces.filter(trace => points.has(trace.pointId)) } } : member);
    const session = ready({ ...config, party, opening: { techniques: [], initiation: { kind: 'entry' } } });
    const battle = new BattleRuntime({ ...session.definition, opening: [...session.definition.opening,
      { kind: 'counter', entity: 'phainon', key: 'phainon/kindling', amount: initial, set: true },
      { kind: 'energy', entity: 'sunday', amount: 150, source: 'sunday' },
    ] });
    battle.queueUltimate('sunday', 'ultimate', battle.advance().window!.id);
    const target = battle.advance().window!;
    expect(target.kind).toBe('target');
    battle.submit(target.id, 'phainon');
    let observed = false;
    let snapshot = battle.snapshot();
    while (snapshot.status === 'running') {
      snapshot = battle.step();
      if (initial !== 11 || unit(battle, 'phainon').counters['phainon/kindling'] !== 12 ||
          facts(battle).some(event => event.kind === 'energyRecovery' && event.actor === 'sunday' && event.target === 'phainon')) continue;
      observed = true;
      expect(battle.ultimateOptions().some(option => option.actor === 'phainon')).toBe(false);
    }
    if (initial === 11) expect(observed).toBe(true);
    expect(snapshot.status, snapshot.diagnostic).not.toBe('blocked');
    expect(unit(battle, 'phainon').counters['phainon/kindling']).toBe(kindling);
    expect(unit(battle, 'phainon').counters['phainon/overflow'] ?? 0).toBe(overflow);
  });

it.each([0, 1])('uses Cerydra E%i native opening target and direct recovery as distinct triggers', eidolon => {
  const config = configuration(30127122, 0);
  const cerydra = archer.find(member => member.build.avatarId === 1412)!.build;
  const white = config.party[0]!;
  const session = ready({ ...config, party: [white, { slot: 2, build: { ...cerydra, eidolon } }], opening: {
    techniques: [{ actor: 'cerydra', target: 'phainon' }], initiation: { kind: 'entry' },
  } });
  session.runtime.advance();
  const events = facts(session.runtime);
  expect(events.find(event => event.kind === 'skillTargetsResolved' && event.actor === 'cerydra')?.skillTargeting?.primary)
    .toEqual(['phainon']);
  expect(events.filter(event => event.kind === 'resourceChanged' && event.actor === 'cerydra' &&
    event.target === 'phainon' && event.resource?.key === 'phainon/kindling').map(event => event.amount)).toEqual(eidolon ? [1, 1] : [1]);
});

it('uses Cyrene special ultimate activation and the dedicated poem on the assembled Phainon Profile', () => {
  const config = configuration(30127122, 0);
  const cyrene = acceptancePreset('remembrance-moc').configuration.party.find(member => member.build.avatarId === 1415)!.build;
  const session = ready({ ...config, party: [config.party[0]!, { slot: 2, build: cyrene }],
    opening: { techniques: [], initiation: { kind: 'entry' } } });
  const battle = new BattleRuntime({ ...session.definition, opening: [...session.definition.opening,
    { kind: 'counter', entity: 'cyrene', key: 'cyrene/recollection', amount: 24, set: true },
  ] });
  battle.queueUltimate('cyrene', 'ultimate', battle.advance().window!.id);
  let snapshot = battle.advance();
  expect(unit(battle, 'phainon').counters['phainon/kindling']).toBe(12);
  const received = () => snapshot.modifiers.some(modifier => modifier.key === 'cyrene/phainon-poem' && modifier.holder === 'phainon');
  for (let count = 0; !received() && count < 20; count++) {
    const window = snapshot.window;
    if (!window) throw new Error(snapshot.diagnostic ?? snapshot.status);
    const actor = snapshot.entities.find(entity => entity.definition.id === window.actor);
    const wanted = window.kind === 'target' ? 'phainon' : actor?.definition.profile === 'demiurge' ? 'skill' : 'basic';
    battle.submit(window.id, window.options.find(option => option.id === wanted)?.id ?? window.options[0]!.id);
    snapshot = battle.advance();
  }
  expect(received()).toBe(true);
  expect(unit(battle, 'phainon').counters['phainon/overflow']).toBeGreaterThan(0);
});
