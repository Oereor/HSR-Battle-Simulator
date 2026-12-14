import { expect, it } from 'vitest';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { sparkleProfile } from '../../src/battle/profiles/allies/sparkle.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import remembrance from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { mocTurbulence, mocTurbulenceProfiles, punchline, turbulenceOpening } from '../../src/battle/profiles/moc-turbulence.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { BattleDefinition, BattleDamageTrace, EntityDefinition, Fact } from '../../src/battle/types.js';

const aha = remembrance.turbulence.aha;

function actor(id: string, team: 'ally' | 'enemy', position: number): EntityDefinition {
  const split = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
  return {
    id, name: id, profile: id, team, slot: position, level: 95, natural: team === 'ally',
    ...(team === 'ally' ? { energyMax: 100 } : {}),
    stats: {
      hp: split(100_000), def: split(1149.9999), spd: split(50),
      sp_rate: { mode: 'total', effective: 0.25 },
    },
  };
}

it('轮次奖金以 20 笑点发起阿哈的十段弹射并保留场地笑点', () => {
  const sparkle = waveOne.players.find(player => player.id === 'sparkle') as PlayerData;
  const ally = actor(sparkle.id, 'ally', 1);
  const first = actor('first', 'enemy', 1);
  const second = { ...actor('second', 'enemy', 2), toughness: 60 };
  const definition: BattleDefinition = {
    id: 'turbulence-test', version: '1', entities: [ally, first, second], points: 3, pointLimit: 5,
    fieldListeners: [...mocTurbulence(5), { kind: 'cycleStarted', run: () => [{ kind: 'fieldResource', key: punchline, amount: 25 }] }],
    opening: [...turbulenceOpening(aha),
      { kind: 'modifier', modifier: { id: 'illusion', key: 'illusion', name: '幻相', holder: ally.id, source: ally.id, stacks: 3 } },
      ...[first, second].map(({ id }) => ({ kind: 'modifier' as const, modifier: {
        id: `${id}-cone-vulnerability`, key: 'cone-vulnerability', name: '愿虹光永驻天空', source: ally.id, holder: id,
        damageTaken: { vulnerabilities: 0.18 },
      } })),
    ],
    profiles: [...mocTurbulenceProfiles(aha, 20), { ...sparkleProfile(sparkle), skills: [
      { id: 'basic', name: '普攻', category: 'basic', plan: () => [] },
    ] }, { id: first.id, skills: [] }, { id: second.id, skills: [] }],
  };
  const battle = new BattleRuntime(definition, { mode: 'observed' });
  function choose(label: string, selected: string) {
    const snapshot = battle.advance();
    expect(snapshot.av).toBe(150);
    expect(snapshot.status, snapshot.diagnostic).toBe('waiting');
    const { window } = snapshot;
    expect(window).toMatchObject({ kind: 'decision', label });
    if (!window) throw new Error('Missing Aha test input');
    battle.submit(window.id, selected);
  }
  choose('要有笑声·弹射 1·阵营', 'no');
  choose('要有笑声·弹射 1·敌方目标', first.id);
  choose('要有笑声·弹射 2·阵营', 'no');
  choose('要有笑声·弹射 2·敌方目标', second.id);
  for (let i = 3; i <= 10; i++) choose(`要有笑声·弹射 ${i}·阵营`, 'yes');

  const snapshot = battle.advance();
  expect(snapshot.fieldResources?.[punchline]).toBe(25);
  expect(snapshot.entities.find(({ definition: { id } }) => id === ally.id)).toMatchObject({ hp: 99_992, energy: 20 });
  const history = battle.history();
  const hits = history.filter(({ kind, label }) => kind === 'damage' && label === '要有笑声')
    .map(({ detail }) => detail as BattleDamageTrace);
  expect(hits[0]).toMatchObject({ kind: 'elation', result: { levelBase: 9398.516, skillMultiplier: 3,
    effectivePunchline: 20, elationMultiplier: 1, vulnerability: { multiplier: 1.3 } } });
  expect(hits[2]).toMatchObject({ kind: 'regular', result: { damage: 1 } });
  expect(hits.map(({ target }) => target)).toEqual([first.id, second.id, ...Array<string>(8).fill(ally.id)]);
  expect(hits.slice(0, 2).map(hit => Math.trunc(hit.result.damage))).toEqual([25375, 22838]);
  expect(Math.trunc(hits.slice(0, 2).reduce((total, hit) => total + hit.result.damage, 0))).toBe(48214);
  const targetDecisions = history.filter(({ kind, label }) => kind === 'decision' && label.startsWith('要有笑声·弹射'));
  expect(targetDecisions).toHaveLength(20);
  expect(targetDecisions.filter(({ label }) => label.endsWith('·阵营'))).toHaveLength(10);
  expect(history.some(({ kind, label, detail }) =>
    kind === 'event' && label === 'attackEnded' && (detail as Fact).actor === 'aha')).toBe(false);
});

it.each([
  [25, 76766.37270370612],
  [30, 81140.5249945156],
  [40, 89420.17040211923],
] as const)('阿哈自然演出消耗 %i 笑点，无易伤时按实际笑点计算并按命中回能', (points, total) => {
  const ally = actor('ally', 'ally', 1);
  const broken = actor('broken', 'enemy', 1);
  const intact = { ...actor('intact', 'enemy', 2), toughness: 60 };
  const battle = new BattleRuntime({
    id: 'aha-natural', version: 'test', entities: [ally, broken, intact], points: 3, pointLimit: 5,
    opening: [...turbulenceOpening(aha), { kind: 'fieldResource', key: punchline, amount: points }],
    profiles: [...mocTurbulenceProfiles(aha, 20), { id: ally.id, skills: [
      { id: 'basic', name: '普攻', category: 'basic', plan: () => [] },
    ] }, { id: broken.id, skills: [] }, { id: intact.id, skills: [] }],
  }, { mode: 'observed' });
  for (let i = 0; i < 10; i++) {
    const snapshot = battle.advance();
    expect(snapshot).toMatchObject({ av: 125, fieldResources: { [punchline]: points }, window: { kind: 'decision' } });
    battle.submit(snapshot.window!.id, i < 4 ? 'no' : 'yes');
    if (i >= 4) continue;
    const target = battle.advance().window!;
    battle.submit(target.id, i === 0 ? broken.id : intact.id);
  }
  const snapshot = battle.advance();
  expect(snapshot.fieldResources?.[punchline]).toBe(0);
  expect(snapshot.queue.some(({ entity }) => entity === 'aha')).toBe(false);
  expect(snapshot.entities.find(({ definition }) => definition.id === ally.id)?.energy).toBe(15);
  const damage = battle.history().filter(({ kind, context }) => kind === 'damage' && context.actor === 'aha')
    .map(({ detail }) => detail as BattleDamageTrace).filter(({ target }) => target !== ally.id);
  expect(damage).toHaveLength(4);
  for (const hit of damage) expect(hit).toMatchObject({ kind: 'elation', result: {
    effectivePunchline: points, vulnerability: { multiplier: 1 }, elationMultiplier: 1,
  } });
  expect(damage.reduce((sum, hit) => sum + hit.result.damage, 0)).toBeCloseTo(total, 6);
});

it('retains Aha progress and punchlines across a real wave change independently of other field objects', () => {
  const ally = { ...actor('ally', 'ally', 1), initialAgRatio: 0.25 };
  const first = actor('first', 'enemy', 1);
  const second = actor('second', 'enemy', 1);
  const field: EntityDefinition = { ...actor('field', 'ally', 2), team: 'neutral', natural: true };
  const definition: BattleDefinition = {
    id: 'field-wave', version: '1', points: 3, pointLimit: 5, entities: [ally, first, field],
    opening: [...turbulenceOpening(aha), { kind: 'fieldResource', key: punchline, amount: 25 }],
    nextWaves: [{ entities: [second] }],
    profiles: [...mocTurbulenceProfiles(aha, 20), { id: 'ally', skills: [{
      id: 'clear', category: 'basic', name: 'clear', plan: () => [
        { kind: 'fixedDamage', source: 'ally', target: 'first', amount: 100000 },
      ],
    }] }, ...['first', 'second', 'field'].map(id => ({ id, skills: [] }))],
  };
  const battle = new BattleRuntime(definition, { mode: 'observed' });
  const firstTurn = battle.advance();
  const prior = firstTurn.queue.find(q => q.entity === 'aha')!;
  expect(prior.remainingAV).toBe(75);
  battle.submit(firstTurn.window!.id, 'clear');
  const next = battle.advance();
  expect(next.wave, next.diagnostic).toBe(2);
  const checkpoint = battle.checkpoint('checkpoint:system:wave:2')!.snapshot;
  expect(checkpoint.queue.find(q => q.entity === 'aha')).toEqual(prior);
  expect(checkpoint.queue.find(q => q.entity === 'field')!.remainingAV).toBe(200);
  expect(checkpoint.fieldResources?.[punchline]).toBe(25);
  expect(checkpoint.queue.some(q => q.entity === 'first')).toBe(false);
  expect(BattleRuntime.replay(definition, battle.exportReplay()).snapshot()).toEqual(next);
});

it('校验场地锁定等级与笑点，不依赖标定档位', () => {
  expect(() => mocTurbulenceProfiles(aha, 25)).not.toThrow();
  expect(() => mocTurbulenceProfiles(aha, -1)).toThrow(/固定笑点/);
  expect(() => mocTurbulenceProfiles({ ...aha, level: 80 }, 20)).toThrow(/欢愉基础值/);
});
