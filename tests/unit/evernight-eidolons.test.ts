import { expect, it } from 'vitest';
import data from '../../src/battle/data/remembrance-moc.json' with { type: 'json' };
import { evernightPassive, evernightProfiles } from '../../src/battle/profiles/allies/evernight.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { BattleDefinition, DamageTrace, EntityDefinition, Fact, Step } from '../../src/battle/types.js';
import { createStatSeedFromPropertyContributions } from '../../src/stat/database-seed.js';

const original = data.players.find(entry => entry.id === 'evernight') as PlayerData;
const owner = original.id;
const evey = 'evernight:evey:1';
const stats = createStatSeedFromPropertyContributions(owner, original.properties).stats;
const ally: EntityDefinition = { id: owner, profile: owner, name: original.name, level: original.level, slot: 1,
  team: 'ally', path: 'Memory', energyMax: original.energyMax!, stats };
const foe: EntityDefinition = { id: 'enemy', profile: 'fixture', name: '敌方单位', level: 80, slot: 1,
  natural: false, team: 'enemy', toughness: 120, weaknesses: ['ice'],
  stats: { hp: { mode: 'total', effective: 1e6 }, def: { mode: 'split', white: 1000, convertible: 1000, converted: 0 } } };

function ranked(eidolon: number) {
  const result = resolveSkills({ avatarId: 1413, form: 0, key: owner, level: original.level, promotion: original.promotion,
    eidolon, traces: original.traces, relics: [], exRankIds: [] });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return { ...result.value, build: { ...original, ...result.value.player }, servant: result.value.servant! };
}

function fixture(eidolon: number, opening: readonly Step[], additions: readonly EntityDefinition[] = []): BattleDefinition {
  const { build, servant } = ranked(eidolon);
  return {
    id: 'evernight-eidolons', version: 'test', points: 3, pointLimit: 5,
    entities: [ally, foe, ...additions], profiles: [...evernightProfiles(build, servant), { id: 'fixture', skills: [] }],
    opening: [...evernightPassive(build, servant), ...opening],
  };
}

it.each([3, 4, 5, 6])('E%i binds team servant efficiency to the living owner and excludes battle events', eidolon => {
  const other = { ...ally, id: 'ally', profile: 'fixture', slot: 2, natural: false };
  const present = { ...other, id: 'present', summoner: other.id, slot: 3 };
  const newcomer = { ...present, id: 'newcomer', slot: 4 };
  const event = { ...newcomer, id: 'field', slot: 6, battleEvent: true, selectable: false, occupiesFormation: false };
  const observed: number[][] = [];
  const read: Step = { kind: 'compute', run: view => {
    observed.push([evey, present.id, newcomer.id, event.id].map(id => view.stat(id, 'break_efficiency')));
    return [];
  } };
  const revive: Step = { kind: 'modifier', modifier: {
    id: 'revive', key: 'revive', holder: owner, source: present.id, name: '测试复活', reviveRatio: 0.5,
  } };
  const lethal: Step = { kind: 'fixedDamage', target: owner, source: foe.id, amount: 1e6 };
  const battle = new BattleRuntime(fixture(eidolon, [
    { kind: 'spawn', entity: newcomer }, read, revive, lethal, read, lethal, read,
    { kind: 'fixedDamage', target: foe.id, source: other.id, amount: 1e6 },
  ], [other, present, event]));
  const snapshot = battle.advance();
  expect(snapshot.diagnostic).toBeUndefined();
  const withOwner = eidolon >= 4 ? [0.5, 0.25, 0.25, 0] : [0, 0, 0, 0];
  expect(observed).toEqual([withOwner, withOwner, [0, 0, 0, 0]]);
});

function advanceEvey(battle: BattleRuntime) {
  let snapshot = battle.advance();
  for (let input = 0; input < 8 && snapshot.window?.actor === evey; input++) {
    battle.submit(snapshot.window.id, snapshot.window.options[0]!.id);
    snapshot = battle.advance();
  }
  return snapshot;
}

it.each([4, 5, 6])('E%i consumes the resolved enhanced servant multiplier and gates the rank 6 refund', eidolon => {
  const { levels, servant } = ranked(eidolon);
  for (const [id, threshold, delta] of [[141301, 3, 1], [141302, 3, 2], [141309, 3, 2], [1141303, 3, 1],
    [1141305, 3, 1], [1141306, 3, 1], [141303, 5, 2], [141304, 5, 2], [1141301, 5, 1], [1141307, 5, 1]] as const) {
    expect(levels.find(row => row.skillId === id)).toMatchObject({ delta: eidolon >= threshold ? delta : 0 });
  }
  const battle = new BattleRuntime(fixture(eidolon, [{ kind: 'counter', entity: owner, key: 'memoria', amount: 19, set: true }]));
  const snapshot = advanceEvey(battle);
  expect(snapshot.diagnostic).toBeUndefined();
  const attack = battle.history().filter(entry => entry.kind === 'damage')
    .map(entry => entry.detail as DamageTrace).find(trace => trace.actor === evey)!;
  const hp = attack.reads.find(read => read.ref.entity === evey && read.ref.stat === 'hp')!.value;
  const [spend, returned] = battle.history().filter(entry => entry.label === 'resourceChanged' &&
    entry.context.skill === 'servant-skill' && (entry.detail as Fact).actor === evey).map(({ detail }) => detail as Fact);
  expect(attack.result.base.damage).toBeCloseTo(hp * servant.skills['1141307']!.params[0]! * spend!.resource!.before);
  const refund = eidolon === 6 ? Math.floor(spend!.resource!.before * 0.3) + 2 : 0;
  expect(spend!.resource!.after).toBe(0);
  if (eidolon === 6) expect(returned?.resource).toMatchObject({ before: 0, after: refund });
  else expect(returned).toBeUndefined();
  expect(battle.inspectEntity(owner).resources.find(entry => entry.id === 'memoria')?.value).toBe(refund + 4);
  expect(attack.result.resistance.penetration).toBe(eidolon === 6 ? 0.2 : 0);
});

it('adds the E6 refund to independently earned Memoria after the initial spend', () => {
  const { build, servant } = ranked(6);
  const definition = fixture(6, [{ kind: 'counter', entity: owner, key: 'memoria', amount: 19, set: true }]);
  const profiles = evernightProfiles(build, servant);
  const battle = new BattleRuntime({ ...definition, profiles: [profiles[0]!, profiles[1]!, {
    id: 'fixture', skills: [], afterDamage: (trace) => trace.actor === evey
      ? [{ kind: 'loseHp', source: foe.id, target: owner, amount: 10 }] : [],
  }] });
  const snapshot = advanceEvey(battle);
  expect(snapshot.diagnostic).toBeUndefined();
  const [paid, returned] = battle.history().filter(entry => entry.label === 'resourceChanged' &&
    entry.context.skill === 'servant-skill' && (entry.detail as Fact).actor === evey).map(({ detail }) => detail as Fact);
  const refund = Math.floor(paid!.resource!.before * 0.3) + 2;
  expect(paid?.resource?.after).toBe(0);
  expect(returned?.resource).toMatchObject({ before: 4, after: 4 + refund });
  expect(battle.inspectEntity(owner).resources.find(entry => entry.id === 'memoria')?.value).toBe(refund + 8);
});
