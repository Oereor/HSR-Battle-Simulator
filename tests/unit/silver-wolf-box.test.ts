import { expect, it } from 'vitest';
import scene from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { silverWolf } from '../../src/battle/profiles/allies/silver-wolf-lv999.js';
import { punchline } from '../../src/battle/profiles/elation.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, ElationDamageTrace, Fact } from '../../src/battle/types.js';

const data = scene.players.find(p => p.id === 'silver-wolf-lv999')! as PlayerData;
const actor = data.id;
const stat = (convertible: number, white = false) => ({ mode: 'split' as const,
  ...(white ? { white: convertible } : {}), convertible, converted: 0 });
function setup(variant: boolean | 'clear' = false) {
  const boxOnly = variant === true;
  const clear = variant === 'clear';
  const two = boxOnly || clear;
  const stats = { hp: stat(1e9, true), atk: stat(2000, true), def: stat(1000, true), spd: stat(100, true), crit_rate: stat(1), crit_dmg: stat(0.5),
    elation_dmg: stat(0), merrymake: stat(0) };
  const definition: BattleDefinition = { id: 'silver-box', version: '1', points: 1, pointLimit: 5,
    entities: [
      { id: actor, name: actor, profile: actor, team: 'ally', slot: 1, level: 80, initialAgRatio: 0, stats },
      { id: 'enemy', name: 'enemy', profile: 'enemy', team: 'enemy', slot: 1, level: 80, stats: two ? { ...stats, hp: stat(100, true) } : stats },
      ...(two ? [{ id: 'enemy2', name: 'enemy2', profile: 'enemy', team: 'enemy' as const, slot: 2, level: 80, stats: { ...stats, hp: stat(100, true) } }] : []),
    ], profiles: [{ ...silverWolf(data), ...(boxOnly ? { skills: [{ id: 'trigger', name: 'trigger', category: 'skill' as const,
      pay: () => [{ kind: 'points' as const, actor, amount: -1 }], plan: () => [] }] } : {}) },
      { id: 'enemy', listeners: owner => [{ kind: 'entityDied', run: (e, view) => e.target === owner
        ? clear ? [{ kind: 'enqueue', request: { kind: 'ability', actor: owner, actorPolicy: 'present', phase: view.entities.some(e => e.definition.team === 'enemy' && e.hp > 0) ? 'actionEnd' : 'waveEnd', priority: 'reaction',
          label: 'test deathrattle', steps: [{ kind: 'spawn', entity: { id: owner + '/child', name: 'child', profile: 'enemy',
            team: 'enemy', slot: owner === 'enemy' ? 1 : 2, level: 80, stats } }] } }]
        : [{ kind: 'fieldResource', key: punchline, amount: 5, source: owner }] : [] }], skills: [{ id: 'wait', name: 'wait', category: 'basic', plan: () => [] }] }],
    opening: [
      { kind: 'modifier', modifier: { id: 'echo', key: 'elation/echo', name: 'echo', source: actor, holder: actor, stacks: 100 } },
      { kind: 'fieldResource', key: punchline, amount: 193 },
      { kind: 'counter', entity: actor, key: 'invincible-player', amount: 1 },
      { kind: 'modifier', modifier: { id: 'mode', key: 'invincible-player', name: '无敌玩家', holder: actor, source: actor } },
      { kind: 'modifier', modifier: { id: 'timed-buff', key: 'test-buff', name: 'timed buff', holder: actor, source: actor, lifetime: { entity: actor, turns: 2 } } },
    ] };
  const battle = new BattleRuntime(definition, { mode: 'observed' });
  battle.submit(battle.advance().window!.id, boxOnly ? 'trigger' : 'enhancedBasic');
  if (boxOnly && battle.advance().window?.label === '补给') battle.submit(battle.snapshot().window!.id, 'yes');
  if (clear) return { battle, definition };
  const next = battle.advance();
  expect(next.diagnostic).toBeUndefined();
  expect(next.window?.label).toBe('头号补给盲盒');
  return { battle, definition };
}

it('selects a regular box before damage and grants beans before reading its damage stats', () => {
  const { battle, definition } = setup();
  expect(battle.history().filter(e => e.kind === 'damage' && e.label === '头号补给盲盒')).toHaveLength(0);
  const window = battle.snapshot().window!;
  const before = battle.snapshot();
  expect(() => battle.submit(window.id, 'invalid')).toThrow();
  expect(battle.snapshot()).toEqual(before);
  battle.submit(window.id, '3');
  battle.advance();
  const events = battle.history();
  const grant = events.find(e => e.kind === 'event' && (e.detail as Fact).resource?.key === punchline &&
    (e.detail as Fact).resource?.after === 196)!;
  const damage = events.find(e => e.kind === 'damage' && e.label === '头号补给盲盒')!;
  expect(grant.sequence).toBeLessThan(damage.sequence);
  const detail = damage.detail as ElationDamageTrace;
  const critical = detail.reads.find(r => r.ref.stat === 'crit_dmg')!;
  // At capped critical chance, the three newly granted score points all add critical damage.
  expect(critical.value).toBeCloseTo(0.5 + 196 * data.skills.talent!.params[5]!, 8);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(events);
});

it('grants the bomb skill points before dealing its damage', () => {
  const { battle } = setup();
  const start = battle.history().length;
  battle.submit(battle.snapshot().window!.id, '2');
  battle.advance();
  const events = battle.history().slice(start);
  const grant = events.find(e => e.label === 'pointsGained')!;
  const damage = events.find(e => e.kind === 'damage' && e.label === '头号补给盲盒')!;
  expect(grant.sequence).toBeLessThan(damage.sequence);
});

it('settles both box targets before death rewards can change the second target damage', () => {
  const { battle, definition } = setup(true);
  battle.submit(battle.snapshot().window!.id, '2');
  battle.advance();
  const events = battle.history();
  const hits = events.filter(e => e.kind === 'damage' && e.label === '头号补给盲盒');
  expect(hits).toHaveLength(2);
  expect((hits[0]!.detail as ElationDamageTrace).result.damage).toBe((hits[1]!.detail as ElationDamageTrace).result.damage);
  const deaths = events.filter(e => e.kind === 'event' && e.label === 'entityDied');
  expect(deaths).toHaveLength(2);
  expect(hits[1]!.sequence).toBeLessThan(deaths[0]!.sequence);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(events);
});

it('ends a lethal salvo before deathrattles and resumes only its unspent shots and boxes in an extra turn', () => {
  const { battle, definition } = setup('clear');
  battle.submit(battle.advance().window!.id, 'enemy');
  const resumed = battle.advance();
  expect(resumed.diagnostic).toBeUndefined();
  expect(resumed.window?.kind).toBe('skill');
  expect(resumed.entities.find(e => e.definition.id === actor)?.counters['salvo-fired']).toBe(2);
  expect(resumed.entities.find(e => e.definition.id === actor)?.counters['invincible-player']).toBe(1);
  const history = battle.history();
  const completed = history.find(e => e.kind === 'event' && e.label === 'actionCompleted')!;
  const spawned = history.find(e => e.kind === 'event' && e.label === 'entitySpawned' && (e.detail as Fact).target?.endsWith('/child'))!;
  expect(completed.sequence).toBeLessThan(spawned.sequence);
  expect(history.filter(e => e.kind === 'damage' && e.label === data.skills.enhancedBasic!.name)).toHaveLength(2);
  expect(resumed.modifiers.find(m => m.id === 'timed-buff')?.lifetime?.turns).toBe(3);
  battle.submit(resumed.window!.id, 'enhancedBasic');
  let draws = 0;
  let boxes = 0;
  while (battle.advance().window?.kind === 'decision') {
    const window = battle.snapshot().window!;
    if (window.label === '头号补给盲盒') {
      boxes++;
      if (boxes === 1) expect(draws).toBe(33);
      battle.submit(window.id, '2');
    } else {
      draws++;
      battle.submit(window.id, window.options[0]!.id);
    }
  }
  expect(battle.snapshot().diagnostic).toBeUndefined();
  expect(draws).toBe(98);
  expect(boxes).toBe(3);
  expect(battle.snapshot().entities.find(e => e.definition.id === actor)?.counters['invincible-player']).toBe(0);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).history()).toEqual(battle.history());
});
