import { countEnemyOccupants } from '../../src/battle/formation.js';
import { continuePostActions } from '../fixtures/battle-input.js';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BattleRuntime, createWaveOneDefinition, waveOneOpening } from '../../src/index.js';
import type { BattleReplay, BreakDamageTrace, Fact, InputWindow } from '../../src/index.js';

it('clears the first wave offline and restores it from the exported decisions', () => {
  const directory = mkdtempSync(join(tmpdir(), 'hsr-wave-one-'));
  try {
    const replayFile = join(directory, 'replay.json');
    const output = execFileSync(process.execPath, ['examples/wave-one.mjs', '--auto', '--out', replayFile], { encoding: 'utf8' });
    expect(output).toContain('waveCleared');
    const replay: BattleReplay = JSON.parse(readFileSync(replayFile, 'utf8'));
    const definition = createWaveOneDefinition();
    const restored = BattleRuntime.replay(definition, replay);
    const repeated = BattleRuntime.replay(definition, replay);
    expect(restored.exportReplay()).toEqual(replay);
    expect(restored.snapshot()).toMatchObject({ status: 'waveCleared' });
    expect(repeated.snapshot()).toEqual(restored.snapshot());
    expect(restored.history()).toContainEqual(expect.objectContaining({
      kind: 'damage', label: '量子击破', detail: expect.objectContaining({ kind: 'break' }),
    }));
    expect(repeated.history()).toEqual(restored.history());
    expect(repeated.actionHistory()).toEqual(restored.actionHistory());
    const capacity = definition.enemyCapacity!;
    const terminalEntities = restored.snapshot().entities;
    const enemies = new Set(terminalEntities.filter(({ definition }) => definition.team === 'enemy').map(({ definition }) => definition.id));
    const active = new Set<string>();
    let revision = 0;
    let peak = 0;
    for (const entry of restored.history()) {
      if (entry.revision !== revision) peak = Math.max(peak, active.size);
      revision = entry.revision;
      if (entry.kind !== 'event') continue;
      const { kind, target } = entry.detail as Fact;
      if (!target || !enemies.has(target)) continue;
      if (kind === 'entitySpawned') active.add(target);
      if (kind === 'entityDied' || kind === 'entityDeparted') active.delete(target);
    }
    expect(Math.max(peak, active.size)).toBe(capacity);
    expect(active.size).toBe(0);
    for (const { checkpoint } of restored.actionHistory()) {
      if (!checkpoint) continue;
      const historical = restored.checkpoint(checkpoint);
      expect(repeated.checkpoint(checkpoint)).toEqual(historical);
      const snapshot = historical!.snapshot;
      expect(countEnemyOccupants(snapshot.entities)).toBeLessThanOrEqual(capacity);
      const naturalEnemies = snapshot.entities.filter(({ definition, hp, departed }) => enemies.has(definition.id) &&
        definition.natural !== false && hp > 0 && !departed).map(({ definition }) => definition.id).sort();
      expect(snapshot.actionOrder.natural.flatMap(({ actions }) => actions).map(({ entity }) => entity)
        .filter((entity) => enemies.has(entity)).sort()).toEqual(naturalEnemies);
    }
    expect(replay.schema).toBe(3);
    expect(replay.version).toMatch(/^wave-one-18:/);
    expect(() => BattleRuntime.replay(definition, { ...replay, version: replay.version.replace(/^wave-one-18:/, 'wave-one-16:') }))
      .toThrow('回放场景、版本或执行范围不匹配');
    expect(restored.snapshot().entities.filter(({ definition: entity, hp }) => entity.team === 'enemy' && hp > 0)).toEqual([]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 60000);

function selectWindow(battle: BattleRuntime, kind: InputWindow['kind'], actor: string, selected: string, origin?: InputWindow['origin']) {
  const window = battle.advance().window;
  expect(window).toMatchObject({ kind, actor, ...(origin ? { origin } : {}) });
  battle.submit(window!.id, selected);
}

function atSparkleBoundary(includeHeal = true, griffinTarget = 'sparkle') {
  const definition = createWaveOneDefinition({ opening: { ...waveOneOpening(),
    techniques: waveOneOpening().techniques.filter(t => includeHeal || t.actor !== 'hyacine') } });
  const battle = new BattleRuntime(definition, { mode: 'seeded', seed: 1 });
  selectWindow(battle, 'enemy', 'griffin', '402301001');
  selectWindow(battle, 'target', 'griffin', griffinTarget);
  selectWindow(battle, 'enemy', 'griffin', '402301002');
  selectWindow(battle, 'skill', 'sparkle', 'skill');
  selectWindow(battle, 'target', 'sparkle', 'archer');
  const snapshot = battle.advance();
  expect(snapshot.window).toMatchObject({ kind: 'postAction', actor: 'sparkle' });
  expect(snapshot.av).toBeCloseTo(37.401820475823655, 10);
  expect(snapshot.queue.find(({ entity }) => entity === 'archer')?.remainingAV).toBe(0);
  if (includeHeal) expect(snapshot.queue.find(({ entity }) => entity === 'hyacine')?.remainingAV).toBeCloseTo(5.56, 2);
  return { battle, definition, snapshot, window: snapshot.window! };
}

it.each([['early', 2], ['late', 3]] as const)('keeps distinct same-AV Sparkle %s input and Cipher lifetime', (timing, duration) => {
  const { battle, snapshot, window } = atSparkleBoundary();
  const sparkleTurn = window.context.turn;
  if (timing === 'early') battle.queueUltimate('sparkle', 'ultimate', window.id);
  battle.submit(window.id, 'continue');
  let archer = battle.advance();
  expect(archer.window).toMatchObject({ kind: 'skill', actor: 'archer' });
  expect(archer.av).toBeCloseTo(snapshot.av, 10);
  const archerTurn = archer.window!.context.turn;
  if (timing === 'late') {
    battle.queueUltimate('sparkle', 'ultimate', archer.window!.id);
    archer = battle.advance();
    expect(archer.window).toMatchObject({ kind: 'skill', actor: 'archer', context: { turn: archerTurn } });
  }
  const cipher = archer.modifiers.find(({ key, holder }) => key === 'cipher' && holder === 'archer')!;
  expect(cipher.lifetime?.turns).toBe(3);
  battle.submit(archer.window!.id, 'basic');
  selectWindow(battle, 'target', 'archer', 'unicorn');
  const after = continuePostActions(battle);
  expect(after.modifiers.find(({ id }) => id === cipher.id)?.lifetime?.turns).toBe(duration);

  const history = battle.history();
  const request = history.find(({ kind, context }) => kind === 'requestStarted' && context.actor === 'sparkle')!;
  const complete = history.find(({ kind, cause }) => kind === 'requestCompleted' && cause === request.cause)!;
  const out = history.find(({ label, context }) => label === 'turnEnded' && context.turn === sparkleTurn)!;
  const turn = history.find(({ label, context }) => label === 'turnStarted' && context.turn === archerTurn)!;
  expect(request.context.turn).toBe(timing === 'early' ? sparkleTurn : archerTurn);
  if (timing === 'early') {
    expect(complete.sequence).toBeLessThan(out.sequence);
    expect(complete.sequence).toBeLessThan(turn.sequence);
  } else expect(request.sequence).toBeGreaterThan(turn.sequence);
  const groupAdvance = history.filter(({ label, context }) => label === 'timelineAdjusted' && context.action === request.context.action)
    .map(({ detail }) => detail as Fact);
  expect(groupAdvance.filter(({ target }) => target === 'sparkle').map(({ amount }) => amount)).toEqual([-1600]);
  expect(groupAdvance.some(({ target, amount }) => target === 'archer' && amount === 0)).toBe(timing === 'early');
  const completeRow = battle.actionHistory().find(({ id }) => id === request.context.action)!;
  const checkpoint = battle.checkpoint(completeRow.checkpoint!)!;
  if (timing === 'early') {
    const zero = checkpoint.snapshot.actionOrder.natural.find(({ remainingAV }) => remainingAV === 0)!;
    expect(zero.actions.map(({ entity }) => entity)).toEqual(['archer', 'hyacine']);
    expect(zero.candidates).toEqual([zero.actions[0]!.id]);
  }
  const end = battle.actionHistory().find(({ id }) => id === `system:${archerTurn}:end`)!;
  expect(battle.checkpoint(end.checkpoint!)?.snapshot.modifiers.find(({ id }) => id === cipher.id)?.lifetime?.turns).toBe(duration);
  const replay = BattleRuntime.replay(createWaveOneDefinition(), battle.exportReplay());
  expect(replay.history()).toEqual(history);
  expect(replay.checkpoint(checkpoint.id)).toEqual(checkpoint);
});

it('matches the observed Archer quantum break against Moonlit Pegasus', () => {
  const { battle, window } = atSparkleBoundary();
  battle.submit(window.id, 'continue');
  const pre = battle.advance().window!;
  expect(pre).toMatchObject({ kind: 'skill', actor: 'archer' });
  battle.queueUltimate('sparkle', 'ultimate', pre.id);
  selectWindow(battle, 'skill', 'archer', 'skill');
  selectWindow(battle, 'target', 'archer', 'unicorn', 'ordinaryTarget');
  for (let shot = 0; shot < 3; shot++) selectWindow(battle, 'target', 'archer', 'unicorn', 'chainTarget');
  const continuation = battle.advance().window!;
  expect(continuation).toMatchObject({ origin: 'chainTarget', actor: 'archer' });
  battle.queueUltimate('archer', 'ultimate', continuation.id);
  selectWindow(battle, 'target', 'archer', 'unicorn', 'ultimateTarget');
  selectWindow(battle, 'target', 'archer', 'unicorn', 'chainTarget');
  continuePostActions(battle);

  const event = battle.history().find(({ kind, label }) => kind === 'damage' && label === '量子击破');
  expect(event?.detail).toMatchObject({ kind: 'break', actor: 'archer', target: 'unicorn', result: {
    kind: 'direct', breakEffect: 0.10368, defense: { ignore: 0.2 }, resistance: { penetration: 0.1 },
  } });
  expect(Math.trunc((event?.detail as BreakDamageTrace).result.damage)).toBe(6271);
  expect(battle.history().filter(({ kind, label }) => kind === 'damage' && label === '伪•螺旋剑')).toHaveLength(6);
  expect(battle.snapshot().entities.find(({ definition }) => definition.id === 'cerydra')?.energy).toBe(130);
  expect(BattleRuntime.replay(createWaveOneDefinition(), battle.exportReplay()).history()).toEqual(battle.history());
});

it.each([
  { technique: true, griffinTarget: 'cerydra', first: 23044, checkpoint: 20526 },
  { technique: false, griffinTarget: 'sparkle', first: 6642, checkpoint: 11839 },
])('matches the observed Ica healing and energy with technique=$technique',
  ({ technique, griffinTarget, first, checkpoint }) => {
    const { battle, definition, window } = atSparkleBoundary(technique, griffinTarget);
    battle.submit(window.id, 'continue');
    const archer = battle.advance().window!;
    expect(archer).toMatchObject({ kind: 'skill', actor: 'archer' });
    battle.queueUltimate('sparkle', 'ultimate', archer.id);
    selectWindow(battle, 'skill', 'archer', 'skill');
    selectWindow(battle, 'target', 'archer', 'unicorn', 'ordinaryTarget');
    for (let shot = 0; shot < 3; shot++) selectWindow(battle, 'target', 'archer', 'unicorn', 'chainTarget');
    battle.queueUltimate('archer', 'ultimate', battle.advance().window!.id);
    if (technique) battle.queueUltimate('cerydra', 'ultimate');
    selectWindow(battle, 'target', 'archer', 'unicorn', 'ultimateTarget');
    selectWindow(battle, 'target', 'archer', 'unicorn', 'chainTarget');

    const before = continuePostActions(battle);
    expect(before.window).toMatchObject({ kind: 'skill', actor: 'hyacine' });
    expect(Math.trunc(before.entities.find(({ definition }) => definition.id === 'hyacine')!.energy)).toBe(81);
    battle.submit(before.window!.id, 'skill');
    const afterSkill = battle.advance();
    expect(afterSkill.window).toMatchObject({ kind: 'postAction', actor: 'hyacine' });
    const hyacine = afterSkill.entities.find(({ definition }) => definition.id === 'hyacine')!;
    expect(hyacine.energy).toBe(140);
    expect(Math.trunc(hyacine.counters['ica-healing']!)).toBe(first);

    battle.queueUltimate('hyacine', 'ultimate', afterSkill.window!.id);
    const final = continuePostActions(battle);
    expect(final.window).toMatchObject({ kind: 'skill', actor: 'cerydra', origin: 'naturalSkill' });
    const owner = final.entities.find(({ definition }) => definition.id === 'hyacine')!;
    const ica = final.entities.find(({ definition }) => definition.profile === 'ica')!;
    expect(ica.definition.panelEnergyMax).toBe(140);
    expect(ica.definition.energyMax).toBeUndefined();
    expect(ica.energy).toBe(0);
    expect(Math.trunc(owner.counters['ica-healing']! + ica.counters['ica-healing']!)).toBe(checkpoint);
    expect(owner.energy).toBeCloseTo(11.94394015, 8);
    const gains = battle.history().filter(({ label }) => label === 'energyChanged').map(({ detail }) => detail as Fact);
    expect(gains.filter(({ actor, target }) => actor === ica.definition.id && target === owner.definition.id)
      .map(({ amount }) => Math.round(amount! * 1e6))).toEqual([45_000_000, 5_971_970]);

    const stats = Object.fromEntries(battle.inspect(ica.definition.id).map((stat) => [stat.effective.ref.stat, stat]));
    expect(['hp', 'atk', 'def'].map((key) => {
      const stat = stats[key]!;
      return [Math.trunc(stat.white!), Math.trunc(stat.effective.value - stat.white!)];
    })).toEqual([[1125, 3136], [864, 887], [1159, 257]]);
    expect(stats.spd?.effective.value).toBe(0);
    expect(stats.heal_rate?.effective.value).toBeCloseTo(1.115606, 8);
    expect(stats.effect_res?.effective.value).toBeCloseTo(0.4564800164, 8);
    expect(stats.break_dmg?.effective.value).toBeCloseTo(0.187920002, 8);
    expect(stats.all_dmg?.effective.value).toBeCloseTo(2.4, 8);
    expect(final.modifiers.filter(({ holder, visible }) => holder === ica.definition.id && visible !== false)
      .map(({ key }) => key).sort()).toEqual([
      'after-rain-hp', 'dawn-healing', 'garden', 'nocturne', 'rainfall-crit', 'storm-lull',
    ]);
    expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(final);
  });
