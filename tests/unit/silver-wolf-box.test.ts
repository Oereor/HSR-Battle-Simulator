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
function setup() {
  const stats = { hp: stat(1e9, true), atk: stat(2000, true), def: stat(1000, true), spd: stat(100, true), crit_rate: stat(1), crit_dmg: stat(0.5),
    elation_dmg: stat(0), merrymake: stat(0) };
  const definition: BattleDefinition = { id: 'silver-box', version: '1', points: 1, pointLimit: 5,
    entities: [
      { id: actor, name: actor, profile: actor, team: 'ally', slot: 1, level: 80, initialAgRatio: 0, stats },
      { id: 'enemy', name: 'enemy', profile: 'enemy', team: 'enemy', slot: 1, level: 80, stats },
    ], profiles: [silverWolf(data), { id: 'enemy', skills: [{ id: 'wait', name: 'wait', category: 'basic', plan: () => [] }] }],
    opening: [
      { kind: 'modifier', modifier: { id: 'echo', key: 'elation/echo', name: 'echo', source: actor, holder: actor, stacks: 100 } },
      { kind: 'fieldResource', key: punchline, amount: 193 },
      { kind: 'counter', entity: actor, key: 'invincible-player', amount: 1 },
    ] };
  const battle = new BattleRuntime(definition, { mode: 'observed' });
  battle.submit(battle.advance().window!.id, 'enhancedBasic');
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
