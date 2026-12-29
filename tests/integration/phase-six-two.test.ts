import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { acceptancePreset, assemble, exportPortableReplay, restorePortableReplay, type BattleConfiguration,
  type BattleSession, type PortableReplay } from '../../src/index.js';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import playerSkills from '../../src/battle/data/player-skills.json' with { type: 'json' };
import phaseSixFour from '../../src/battle/data/player-phase-six-four.json' with { type: 'json' };
import { characterDefinitions } from '../../src/battle/profiles/character-definitions.js';
import { advanceSolver, applySolverAction } from '../../src/battle/solver-driver.js';
import type { BattleDamageTrace } from '../../src/battle/types.js';
import { play as playAcheron } from '../../scenarios/acheron-moc/functional.mjs';
import { play as playBreak } from '../../scenarios/break-moc/functional.mjs';

function rankParty(configuration: BattleConfiguration, ranks: Readonly<Record<number, number>>) {
  return configuration.party.map(member => ({
    ...member, build: { ...member.build, eidolon: ranks[member.build.avatarId] ?? member.build.eidolon },
  }));
}

const forms = { ...playerSkills.forms, ...phaseSixFour.forms } as Record<string, {
  id: string; skills: { point?: string }[]; servant?: { skills: { point?: string }[] };
}>;

function bareBuild(avatarId: number, form: number, eidolon: number): NormalizedCharacterBuild {
  const entry = forms[`${avatarId}/${form}`]!;
  const points = new Set([...entry.skills, ...entry.servant?.skills ?? []].flatMap(skill => skill.point ? [skill.point] : []));
  return { key: entry.id, avatarId, form, eidolon, level: 80, promotion: 6,
    exRankIds: [], traces: [...points].map(pointId => ({ pointId, rawLevel: 1 })), relics: [] };
}

it.each(characterDefinitions)('assembles $avatarId/$form at every declared Eidolon', definition => {
  for (let eidolon = 0; eidolon <= (definition.maxSupportedEidolon ?? 6); eidolon++) {
    const build = bareBuild(definition.avatarId, definition.form, eidolon);
    const stage = [1506, 1501, 1503, 1511].includes(definition.avatarId) ? 30127123 : 30127122;
    const assembled = assemble({ seed: 1, worldLevel: 6, stage, party: [{ slot: 1, build }] });
    if (!assembled.ok) throw new Error(JSON.stringify({ eidolon, diagnostics: assembled.diagnostics }));
    expect(assembled.value.configuration.party[0]?.build.eidolon).toBe(eidolon);
    expect(assembled.value.members).toHaveLength(1);
  }
});

function remembranceParty(): BattleConfiguration {
  const preset = acceptancePreset('remembrance-moc').configuration;
  const party = rankParty(preset, { 1407: 6, 1413: 6, 1409: 6 }).filter(member => member.build.avatarId !== 1415);
  return {
    ...preset, stage: 30127122, seed: 1, worldLevel: 6,
    party: [...party, { slot: 4, build: bareBuild(8008, 0, 6) }],
    opening: {
      techniques: [{ actor: 'hyacine' }, { actor: 'evernight' }, { actor: 'castorice' }],
      initiation: { kind: 'attack', actor: 'castorice' },
    },
  };
}

function advanceParty({ runtime }: BattleSession, inputs: number, skills: readonly string[]) {
  for (let index = 0; index < inputs; index++) {
    const decision = advanceSolver(runtime, { sample: 'windows' });
    if (decision.kind === 'terminal') return;
    if (decision.kind !== 'decision') throw new Error(decision.reason);
    const action = decision.actions.find(entry => entry.kind === 'ultimate') ??
      decision.actions.find(entry => entry.kind === 'choose' && skills.includes(entry.selected)) ??
      decision.actions[0]!;
    applySolverAction(runtime, action);
  }
}

function verifyIndependent(replay: PortableReplay) {
  const child = spawnSync(process.execPath, ['--input-type=module', '--eval', `
    import { readFileSync } from 'node:fs';
    import { restorePortableReplay, exportPortableReplay } from 'hsr-battle-simulator';
    process.stdout.write(JSON.stringify(exportPortableReplay(restorePortableReplay(JSON.parse(readFileSync(0, 'utf8'))))));
  `], { input: JSON.stringify(replay), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 30_000 });
  expect(child.stderr).toBe('');
  expect(child.status).toBe(0);
  expect(JSON.parse(child.stdout)).toEqual(JSON.parse(JSON.stringify(replay)));
}

it('runs E6 Remembrance Trailblazer with three E6 summon profiles through formal inputs and Replay 4', () => {
  const assembled = assemble(remembranceParty());
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.diagnostics));
  const session = assembled.value;
  advanceParty(session, 30, ['claw', 'enhancedSkill', 'skill']);
  const roster = session.runtime.snapshot().entities.map(entity => entity.definition.profile);
  expect(roster).toEqual(expect.arrayContaining(['ica', 'evey', 'netherwing', 'mimi']));
  const replay = exportPortableReplay(session);
  expect(replay.schema).toBe(4);
  expect(replay.inputs.length).toBeGreaterThanOrEqual(30);
  expect(exportPortableReplay(restorePortableReplay(replay))).toEqual(replay);
}, 30_000);

it('runs E6 enhanced Seele with E6 Cerydra through a formal Ambush and Replay 4', () => {
  const fixture = acceptancePreset('archer-moc').configuration.party;
  const cerydra = fixture.find(member => member.build.avatarId === 1412)!.build;
  const hyacine = fixture.find(member => member.build.avatarId === 1409)!.build;
  const party = [bareBuild(1102, 1, 6), { ...cerydra, eidolon: 6 },
    bareBuild(1004, 1, 6), { ...hyacine, eidolon: 6 }].map((build, index) => ({ slot: index + 1, build }));
  const first = party[0]!.build.key;
  const assembled = assemble({ stage: 30127122, seed: 5, worldLevel: 6, party,
    opening: { techniques: [{ actor: cerydra.key, target: first }], initiation: { kind: 'attack', actor: first } },
  });
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.diagnostics));
  const session = assembled.value;
  advanceParty(session, 34, ['skill']);
  expect(session.runtime.history().some(entry =>
    entry.context.skillUse?.actor === 'seele' && entry.context.skillUse.copied)).toBe(true);
  const replay = exportPortableReplay(session);
  expect(replay.schema).toBe(4);
  expect(exportPortableReplay(restorePortableReplay(replay))).toEqual(replay);
}, 30_000);

it('clears the formal Tierce stage with four E6 Elation characters and verifies Replay 4', () => {
  const configuration = acceptancePreset('elation-moc').configuration;
  const assembled = assemble({ ...configuration, party: rankParty(configuration, { 1506: 6, 1501: 6, 1503: 6, 1511: 6 }),
    seed: 1 });
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.diagnostics));
  const session = assembled.value;
  advanceParty(session, 100, ['enhancedSkill', 'enhancedBasic', 'skill', 'basic']);
  expect(session.runtime.history().some(entry =>
    entry.kind === 'damage' && (entry.detail as BattleDamageTrace).kind === 'elation')).toBe(true);
  const replay = exportPortableReplay(session);
  expect(replay.schema).toBe(4);
  expect(replay.goal).toMatchObject({ status: 'won', wavesCleared: 2 });
  verifyIndependent(replay);
}, 60_000);

it.each([
  { id: 'acheron-moc', play: playAcheron, ranks: { 1308: 6, 1507: 6, 1306: 6, 1222: 6 } },
  { id: 'break-moc', play: playBreak, ranks: { 1310: 6, 1225: 6, 8006: 6, 1321: 6 } },
])('clears the $id node with E6 characters and verifies victory in a fresh process', ({ id, play, ranks }) => {
  const configuration = acceptancePreset(id).configuration;
  const assembled = assemble({ ...configuration, party: rankParty(configuration, ranks), seed: 1 });
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.diagnostics));
  const session = assembled.value;
  const result = play(session.runtime);
  expect(result.status, result.diagnostic).toBe('victory');
  const replay = exportPortableReplay(session);
  expect(replay.goal).toMatchObject({ status: 'won', wavesCleared: 2 });
  verifyIndependent(replay);
}, 60_000);
