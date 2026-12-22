import { expect, it } from 'vitest';
import { acceptancePreset, createWaveOneDefinition } from '../../src/index.js';
import waveOne from '../../src/battle/data/wave-one.json' with { type: 'json' };
import { hyacinePassive, hyacineProfiles } from '../../src/battle/profiles/allies/hyacine.js';
import { icaHealing } from '../../src/battle/profiles/allies/poems.js';
import { resolveSkills } from '../../src/battle/resolve-skills.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { DamageTrace, Fact, Step } from '../../src/battle/types.js';

const original = waveOne.players.find(entry => entry.id === 'hyacine') as PlayerData;
const build = acceptancePreset('archer-moc').configuration.party.find(member => member.build.avatarId === 1409)!.build;
const definition = createWaveOneDefinition();
const owner = definition.entities.find(entry => entry.id === original.id)!;
const enemy = { ...definition.entities.find(entry => entry.id === 'griffin')!, natural: false };
const ica = {
  ...owner, id: 'ica:1', name: '小伊卡', profile: 'ica', summoner: owner.id, natural: false, slot: 5,
  stats: { ...owner.stats, spd: { mode: 'split', white: 40, convertible: 40, converted: 0 } as const },
};

function resolve(eidolon: number) {
  const resolution = resolveSkills({ ...build, eidolon });
  if (!resolution.ok) throw new Error(JSON.stringify(resolution.diagnostics));
  return { ...resolution.value, data: { ...original, ...resolution.value.player }, servant: resolution.value.servant! };
}

it.each([3, 4, 5, 6])('E%i reads the actual master speed for both Storm Lull recipients', eidolon => {
  const { data, servant } = resolve(eidolon);
  const observed: number[][] = [];
  const read: Step = { kind: 'compute', run: view => {
    observed.push([view.stat(owner.id, 'crit_dmg'), view.stat(ica.id, 'crit_dmg')]);
    return [];
  } };
  const battle = new BattleRuntime({
    ...definition,
    profiles: [...hyacineProfiles(data, servant), { id: enemy.profile, skills: [] }],
    entities: [{ ...owner, stats: { ...owner.stats, spd: { mode: 'split', white: 205, convertible: 205, converted: 0 } } }, enemy],
    opening: [...hyacinePassive(data), { kind: 'spawn', entity: ica }, read,
      { kind: 'modifier', modifier: {
        id: 'speed', key: 'speed', source: owner.id, holder: owner.id, name: '速度',
        resolved: [{ id: 'speed/spd', source: { instanceId: 'speed', effectId: 'speed', entity: owner.id },
          target: { stat: 'spd', entity: owner.id }, operation: 'add', layer: 'convertible', value: 300 }],
      } }, read],
  });
  const { status, diagnostic } = battle.advance();
  expect(status, diagnostic).toBe('waiting');
  for (const index of [0, 1]) {
    expect(observed[0]![index]).toBeCloseTo(original.stats.crit_dmg! + (eidolon >= 4 ? 0.1 : 0));
    expect(observed[1]![index]).toBeCloseTo(original.stats.crit_dmg! + (eidolon >= 4 ? 4 : 0));
  }
});

it.each([2, 3, 4, 5, 6])('E%i resolves all four servant IDs and consumes the current attack multiplier', eidolon => {
  const { data, servant, levels } = resolve(eidolon);
  for (const [skillId, threshold, gained] of [[140901, 3, 1], [140903, 3, 2], [1140901, 3, 1], [140902, 5, 2],
    [140904, 5, 2], [1140903, 5, 1], [1140905, 5, 1], [1140906, 5, 1]] as const) {
    const delta = eidolon >= threshold ? gained : 0;
    expect(levels.find(entry => entry.skillId === skillId)).toMatchObject({ delta });
  }
  const battle = new BattleRuntime({
    ...definition,
    profiles: [...hyacineProfiles(data, servant), { id: enemy.profile, skills: [] }],
    entities: [owner, enemy],
    opening: [{ kind: 'spawn', entity: ica },
      { kind: 'modifier', modifier: {
        id: 'rain', key: 'after-rain', source: owner.id, holder: owner.id, name: '雨过天晴', stacks: 2,
      } },
      { kind: 'counter', entity: ica.id, key: icaHealing, amount: 1000, set: true }],
  });
  const first = battle.advance().window!;
  battle.submit(first.id, 'basic');
  const selection = battle.advance().window!;
  battle.submit(selection.id, enemy.id);
  const snapshot = battle.advance();
  expect(snapshot.status, snapshot.diagnostic).not.toBe('blocked');
  const history = battle.history();
  const entry = history.find(event => event.kind === 'damage' && (event.detail as DamageTrace).actor === ica.id)!;
  const attack = entry.detail as DamageTrace;
  const cumulative = 1000 + history.filter(event => event.sequence < entry.sequence && event.label === 'healed')
    .reduce((total, event) => total + ((event.detail as Fact).nominalAmount ?? 0), 0);
  expect(attack.result.base.damage).toBeCloseTo(cumulative * servant.skills['1140901']!.params[0]!);
  expect(attack.result.resistance.penetration).toBe(eidolon === 6 ? 0.2 : 0);
  expect(snapshot.entities.find(entry => entry.definition.id === ica.id)?.counters[icaHealing]).toBeCloseTo(
    cumulative * (eidolon === 6 ? 0.88 : 0.5),
  );
});

it('E6 aura ignores battle events and follows Ica departure and reentry', () => {
  const { data, servant } = resolve(6);
  const field = { ...ica, id: 'field', profile: 'fixture', slot: 4, battleEvent: true, selectable: false, occupiesFormation: false };
  const hit = (actor: string): Step => ({ kind: 'attack', attack: {
    actor, category: 'basic', label: '抗性穿透测试', element: 'wind', hits: [{ targets: [enemy.id], flat: 100, crit: false }],
  } });
  const battle = new BattleRuntime({
    ...definition,
    profiles: [...hyacineProfiles(data, servant), { id: enemy.profile, skills: [] }, { id: field.profile, skills: [] }],
    entities: [owner, enemy, field],
    opening: [hit(owner.id), { kind: 'spawn', entity: ica }, hit(owner.id), hit(field.id),
      { kind: 'depart', entity: ica.id, reason: '测试离场' }, hit(owner.id),
      { kind: 'spawn', entity: { ...ica, id: 'ica:2' } }, hit(owner.id)],
  });
  const snapshot = battle.advance();
  expect(snapshot.status, snapshot.diagnostic).not.toBe('blocked');
  const attacks = battle.history().filter(entry => entry.kind === 'damage').map(entry => entry.detail as DamageTrace);
  expect(attacks.map(entry => entry.result.resistance.penetration)).toEqual([0, 0.2, 0, 0, 0.2]);
});
