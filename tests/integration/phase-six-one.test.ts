import { expect, it } from 'vitest';
import { acceptancePreset, assemble, exportPortableReplay, restorePortableReplay } from '../../src/index.js';
import { advanceSolver, applySolverAction } from '../../src/battle/solver-driver.js';
import type { NormalizedCharacterBuild } from '../../src/battle/build-contract.js';
import data from '../../src/battle/data/player-skills.json' with { type: 'json' };

const testGear = acceptancePreset('archer-moc').configuration.party[0]!.build.relics;
const forms = data.forms as Record<string, {
  id: string; skills: { point?: string }[]; servant?: { skills: { point?: string }[] };
}>;

function build(identity: string, cone?: number): NormalizedCharacterBuild {
  const [avatarId, form] = identity.split('/').map(Number);
  const entry = forms[identity]!;
  const points = new Set([...entry.skills, ...entry.servant?.skills ?? []].flatMap(s => s.point ? [s.point] : []));
  return {
    key: entry.id, avatarId: avatarId!, form: form!, level: 80, promotion: 6,
    eidolon: ['8007', '8008', '1004', '1102'].includes(String(avatarId)) ? 6 : 0,
    exRankIds: [], traces: [...points].map(pointId => ({ pointId, rawLevel: 1 })), relics: testGear,
    ...(cone ? { lightCone: { id: cone, rank: 4, level: 80, promotion: 6 } } : {}),
  };
}

it.each(['8006/0', '8008/0'])('rejects duplicate Trailblazers in a formal party (%s)', other => {
  const first = build('8007/0');
  const duplicate = { ...build(other), key: 'duplicate' };
  const result = assemble({ stage: 30127122, party: [{ slot: 1, build: first }, { slot: 2, build: duplicate }] });
  expect(result).toMatchObject({ ok: false, diagnostics: [expect.objectContaining({ code: 'PARTY_MEMBER' })] });
});

it('reports the dedicated poem gap for either Remembrance Trailblazer ID', () => {
  for (const id of ['8007/0', '8008/0']) {
    const result = assemble({ stage: 30127122, party: [{ slot: 1, build: build(id) }, { slot: 2, build: build('1415/0') }] });
    expect(result).toMatchObject({ ok: false, diagnostics: [expect.objectContaining({
      code: 'DEDICATED_POEM', contentId: '1141513',
    })] });
  }
});

it.each([
  { seats: ['8008/0', '1409/0', '1308/0', '1004/1'], cones: [22006, undefined, undefined, 23004] },
  { seats: ['1102/1', '1412/0', '1004/1', '1409/0'], cones: [24001, undefined, 23004] },
])('drives the formal node using solver choices for $seats', ({ seats, cones }) => {
  const result = assemble({ stage: 30127122, worldLevel: 6, seed: 5,
    party: seats.map((seat, i) => ({ slot: i + 1, build: build(seat, cones[i]) })) });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  const { runtime } = result.value;
  for (let i = 0; i < 18; i++) {
    const decision = advanceSolver(runtime, { sample: 'windows' });
    if (decision.kind !== 'decision') throw new Error(JSON.stringify(decision));
    if (decision.context.kind === 'skill') {
      expect(decision.actions.every(a => a.kind !== 'choose' || !a.label.includes('自动施放'))).toBe(true);
    }
    const action = decision.actions.find(a => a.kind === 'ultimate') ??
      decision.actions.find(a => a.kind === 'choose' && a.selected === 'skill') ?? decision.actions[0]!;
    applySolverAction(runtime, action);
  }
  const pack = exportPortableReplay(result.value);
  expect(pack.schema).toBe(4);
  expect(pack.inputs.length).toBeGreaterThanOrEqual(18);
  expect(exportPortableReplay(restorePortableReplay(pack))).toEqual(pack);
}, 20_000);
