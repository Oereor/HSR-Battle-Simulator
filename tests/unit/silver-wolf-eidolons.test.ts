import { expect, it } from 'vitest';
import { acceptancePreset } from '../../src/index.js';
import source from '../../src/battle/data/elation-moc.json' with { type: 'json' };
import { punchline } from '../../src/battle/profiles/elation.js';
import { silverPassive, silverWolf } from '../../src/battle/profiles/allies/silver-wolf-lv999.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { DamageTrace, ElationDamageTrace, Element, EntityDefinition, EntityProfile, Step } from '../../src/battle/types.js';

const snapshot = source.players.find(player => player.avatarId === 1506) as PlayerData;
const actor = snapshot.id;
const template = acceptancePreset('elation-moc').configuration.party.find(entry => entry.build.avatarId === 1506)!.build;

function build(eidolon: number): PlayerData {
  const result = resolveSkills({ ...template, eidolon });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return { ...snapshot, ...result.value.player };
}

const base = (white: number) => ({ mode: 'split' as const, white, convertible: white, converted: 0 });
const additive = (convertible: number) => ({ mode: 'split' as const, convertible, converted: 0 });
function unit(id: string, team: 'ally' | 'enemy', slot: number): EntityDefinition {
  return { id, name: id, profile: id, team, slot, level: 80, natural: id === actor, toughness: team === 'enemy' ? 500 : 0,
    resistances: { fire: 0.4, thunder: -0.3 }, stats: {
      hp: base(10_000_000), def: base(500), atk: base(1000), spd: base(100), crit_rate: additive(0), crit_dmg: additive(0.5),
    } };
}

function setup(data: PlayerData, opening: readonly Step[], enemyListeners: EntityProfile['listeners'] = () => []) {
  const profile = silverWolf(data);
  const probe: EntityProfile['skills'][number] = { id: 'probe', name: '探针', category: 'basic', plan: () => [] };
  return new BattleRuntime({ id: 'silver-ranks', version: '1', points: 3, pointLimit: 5,
    entities: [unit(actor, 'ally', 1), unit('ally', 'ally', 2), unit('enemy', 'enemy', 1)],
    profiles: [{ ...profile, skills: [...profile.skills, probe] }, { id: 'ally', skills: [] },
      { id: 'enemy', skills: [], listeners: enemyListeners }],
    opening: [...silverPassive(data), ...opening],
  });
}

const playerCount = (battle: BattleRuntime, key: string) => battle.snapshot().entities
  .find(entity => entity.definition.id === actor)?.counters[key];

const setMode: Step[] = [{ kind: 'counter', entity: actor, key: 'invincible-player', amount: 1 },
  { kind: 'modifier', modifier: { id: 'wolf-mode', key: 'invincible-player', name: '无敌玩家', source: actor, holder: actor } }];

it('E2 keeps the upgrade threshold independent of current score and pays at extra turn start', () => {
  const opening: Step[] = [...setMode,
    { kind: 'counter', entity: actor, key: 'rank02-accrued-score', amount: 119 },
    { kind: 'counter', entity: actor, key: 'hidden-score', amount: 80 },
    { kind: 'counter', entity: actor, key: 'hidden-score', amount: -50, resource: { source: actor } },
    { kind: 'counter', entity: actor, key: 'hidden-score', amount: 1, resource: { source: actor } },
  ];
  for (const eidolon of [1, 2, 6]) {
    const battle = setup(build(eidolon), opening);
    const input = battle.advance().window!;
    expect(playerCount(battle, 'hidden-score')).toBe(31);
    expect(playerCount(battle, 'rank02-accrued-score')).toBe(eidolon >= 2 ? 120 : 119);
    expect(playerCount(battle, 'invincible-player')).toBe(1);
    battle.submit(input.id, 'probe');
    battle.advance();
    expect(playerCount(battle, 'rank02-accrued-score')).toBe(eidolon >= 2 ? 0 : 119);
    expect(playerCount(battle, 'invincible-player')).toBe(eidolon >= 2 ? 2 : 1);
    expect(battle.history().filter(event => event.label === 'extraTurnStarted')).toHaveLength(eidolon >= 2 ? 1 : 0);
  }
});

it('E4 reads added effective punchline for each enhanced elation hit', () => {
  for (const eidolon of [3, 4, 6]) {
    const data = build(eidolon);
    const battle = setup(data, [...setMode, { kind: 'fieldResource', key: punchline, amount: 12 },
      { kind: 'enqueue', request: { kind: 'ability', actor, skill: 'elation', label: 'test elation' } },
    ], () => [{ kind: 'damage', run: (event, view) => event.actor === actor && view.fieldResources?.[punchline] === 12
      ? [{ kind: 'fieldResource', key: punchline, amount: 3 }] : [] }]);
    battle.advance();
    const hits = battle.history().filter(event => event.kind === 'damage' && event.label === data.skills.enhancedElation!.name)
      .map(event => (event.detail as ElationDamageTrace).result.effectivePunchline);
    expect(hits.length).toBeGreaterThan(1);
    expect(hits[0]).toBe(eidolon >= 4 ? 72 : 12);
    expect(hits.slice(1).every(points => points === (eidolon >= 4 ? 87 : 12))).toBe(true);
  }
});

function hit(element: Element, target = 'enemy'): Step {
  return { kind: 'attack', attack: { actor: 'ally', label: `${element}/${target}`, category: 'skill', element,
    hits: [{ targets: [target], flat: 100, toughness: 5 }] } };
}

it('E6 attaches all weaknesses to current and spawned enemies and preserves separate resistance terms', () => {
  const cases = ['physical', 'fire', 'ice', 'wind', 'thunder', 'quantum', 'imaginary'] as const;
  for (const eidolon of [5, 6]) {
    const battle = setup(build(eidolon), [
      { kind: 'modifier', modifier: { id: 'gear', name: '装备减抗', holder: 'enemy', source: 'ally',
        damageTaken: { element: 'fire', resistanceReduction: 0.1 }, key: 'gear' } },
      ...cases.map(element => hit(element)),
      { kind: 'spawn', entity: { ...unit('new', 'enemy', 2), profile: 'enemy' } }, hit('fire', 'new'),
    ]);
    battle.advance();
    const hits = battle.history().filter(event => event.kind === 'damage').map(event => event.detail as DamageTrace);
    expect(hits.map(detail => detail.toughness.applied)).toEqual(Array(8).fill(eidolon === 6 ? 5 : 0));
    expect(hits[1]!.result.resistance.effective).toBeCloseTo(eidolon === 6 ? -0.1 : 0.3);
    expect(hits[2]!.result.resistance.effective).toBeCloseTo(eidolon === 6 ? -0.2 : 0);
    expect(hits[4]!.result.resistance.effective).toBeCloseTo(eidolon === 6 ? -0.2 : -0.3);
    expect(hits[7]!.result.resistance.effective).toBeCloseTo(eidolon === 6 ? 0 : 0.4);
  }
});

it('E6 adds merrymake only during an enhanced basic and does not change its points', () => {
  for (const eidolon of [5, 6]) {
    const data = build(eidolon);
    const battle = setup(data, [...setMode, { kind: 'modifier', modifier: { id: 'echo', key: 'elation/echo',
      name: '好活当赏', source: actor, holder: actor, stacks: 100 } }]);
    const window = battle.advance().window!;
    battle.submit(window.id, 'enhancedBasic');
    battle.advance();
    const first = battle.history().find(event => event.kind === 'damage' && event.label === data.skills.enhancedBasic!.name)!
      .detail as ElationDamageTrace;
    expect(first.result.effectivePunchline).toBe(100);
    expect(first.reads.find(read => read.ref.stat === 'merrymake')?.value).toBe(eidolon === 6 ? 0.5 : 0);
    expect(battle.snapshot().modifiers.some(modifier => modifier.key === 'silver-wolf-rank06-salvo')).toBe(false);
  }
});

it('E3/E5 read effective basic, blind-box, skill and Elation rows', () => {
  const e2 = build(2);
  const e3 = build(3);
  const e5 = build(5);
  for (const [key, delta] of [['basic', 1], ['skill', 2], ['enhancedBasic', 1], ['150610', 1], ['150612', 1], ['150618', 1],
    ['elation', 1], ['enhancedElation', 1]] as const) {
    expect(e3.skills[key]!.level).toBe(e2.skills[key]!.level! + delta);
  }
  for (const [key, delta] of [['ultimate', 2], ['talent', 2], ['elation', 1], ['enhancedElation', 1]] as const) {
    expect(e5.skills[key]!.level).toBe(e3.skills[key]!.level! + delta);
  }
  for (const player of [e2, e3, e5]) {
    const basic = setup(player, []);
    basic.submit(basic.advance().window!.id, 'basic');
    basic.submit(basic.advance().window!.id, 'enemy');
    basic.advance();
    const basicHit = basic.history().find(event => event.kind === 'damage')!.detail as DamageTrace;
    expect(basicHit.result.base.damage).toBeCloseTo(1000 * player.skills.basic!.params[0]!);
    const skill = setup(player, []);
    skill.submit(skill.advance().window!.id, 'skill');
    skill.advance();
    const skillHit = skill.history().find(event => event.kind === 'damage')!.detail as DamageTrace;
    expect(skillHit.result.base.damage).toBeCloseTo(1000 * player.skills.skill!.params[0]!);
    const abilities = setup(player, [...setMode,
      { kind: 'enqueue', request: { kind: 'ability', actor, skill: 'elation', label: 'test elation' } },
      { kind: 'enqueue', request: { kind: 'ability', actor, skill: 'technique', label: 'test box' } },
    ]);
    abilities.advance();
    const traces = abilities.history().filter(event => event.kind === 'damage').map(event => event.detail as ElationDamageTrace);
    expect(traces[0]!.result.skillMultiplier).toBe(player.skills.enhancedElation!.params[0]);
    const box = traces.at(-1)!;
    expect(box.result.skillMultiplier).toBe(player.skills.ultimate!.params[2]);
    expect(box.toughness.base).toBe(player.skills['150618']!.toughness![1]);
  }
});
