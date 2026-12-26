import { describe, expect, it } from 'vitest';
import {
  acceptancePreset, assemble, assembleAcceptancePreset, battleScenarios, BattleRuntime, stageCatalog,
  type BattleSession, type NormalizedCharacterBuild,
} from '../../src/index.js';
import { composeStage } from '../../src/battle/stage-battle.js';
import { composePlayerScenario } from '../../src/battle/profiles/player-catalog.js';

function party(...avatars: number[]) {
  const builds = battleScenarios.flatMap(({ id }) => acceptancePreset(id).configuration.party.map(({ build }) => build));
  return avatars.map((avatarId, i) => {
    const source = builds.find(build => build.avatarId === avatarId)!;
    const build: NormalizedCharacterBuild = { key: source.key, avatarId, form: source.form, level: 76, promotion: 6,
      eidolon: 0, exRankIds: [], relics: [], traces: source.traces };
    return { slot: i + 1, build };
  });
}

function session(input: Parameters<typeof assemble>[0]): BattleSession {
  const result = assemble(input);
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const foes = (battle: BattleSession) => battle.definition.entities.filter(entity => entity.team === 'enemy');

describe('independent stage and party assembly', () => {
  it('indexes the locked nodes by ID and full key and returns detached data', () => {
    const keys = stageCatalog.keys();
    expect(keys.map(key => key.stageId)).toEqual([30126122, 30127121, 30127122, 30127123, 30512011, 30512021, 30512022]);
    for (const key of keys) {
      expect(stageCatalog.lookup(key)).toEqual(stageCatalog.lookup(key.stageId));
      expect(stageCatalog.lookup({ ...key, node: 9 })).toMatchObject({ ok: false, diagnostics: [{ code: 'UNKNOWN_STAGE' }] });
    }
    expect(stageCatalog.enemyData(4013010)?.templateId).toBe(4013010);
    expect(stageCatalog.enemyData(4013010)).not.toBe(stageCatalog.enemyData(4013010));
  });

  it('changes party independently of stage, and stage independently of party', () => {
    const a = session({ stage: 30127122, party: party(1306), seed: 22 });
    const b = session({ stage: 30127122, party: party(1409, 1407), worldLevel: 6, seed: 22 });
    const c = session({ stage: 30127121, party: party(1306), seed: 22 });
    expect(foes(a)).toEqual(foes(b));
    expect(a.definition.nextWaves?.map(wave => wave.entities)).toEqual(b.definition.nextWaves?.map(wave => wave.entities));
    expect(a.definition.profiles.filter(p => p.id.startsWith('stage-')).map(p => [p.id, p.inputKey]))
      .toEqual(b.definition.profiles.filter(p => p.id.startsWith('stage-')).map(p => [p.id, p.inputKey]));
    expect(foes(a)).not.toEqual(foes(c));
    expect(a.definition.inputKey).not.toBe(b.definition.inputKey);
    expect(a.definition.inputKey).not.toBe(c.definition.inputKey);
    for (const battle of [a, b, c]) {
      const outcome = battle.runtime.advance();
      expect(outcome.status, outcome.diagnostic).not.toBe('blocked');
      expect(outcome.av).toBeGreaterThan(0);
    }
  });

  it('isolates runtimes, incorporates execution inputs and rejects an opening from another party', () => {
    const config = { stage: 30127122, party: party(1306), seed: 13 };
    const a = session(config);
    const b = session(config);
    const before = b.runtime.snapshot();
    const once = a.runtime.advance();
    expect(b.runtime.snapshot()).toEqual(before);
    expect(b.runtime.advance()).toEqual(once);
    expect(a.definition.inputKey).not.toBe(session({ ...config, seed: 14 }).definition.inputKey);
    expect(a.definition.inputKey).not.toBe(session({ ...config, actionBudget: 140 }).definition.inputKey);
    expect(assemble({ ...config, opening: {
      techniques: [{ actor: 'acheron' }], initiation: { kind: 'technique', actor: 'acheron' },
    } })).toMatchObject({ ok: false, diagnostics: [{ code: 'OPENING' }] });
  });

  it('enters the shared-HP second wave through the ordinary clear pipeline', () => {
    const { definition } = session({ stage: 30127122, party: party(1306) });
    const runtime = new BattleRuntime({ ...definition, opening: [...definition.opening,
      { kind: 'compute', run: view => view.entities.filter(entity => entity.definition.team === 'enemy').map(entity => ({
        kind: 'fixedDamage', source: 'sparkle', target: entity.definition.id, amount: entity.hp,
      })) },
    ] });
    let snapshot = runtime.snapshot();
    while (snapshot.status === 'running' && snapshot.wave === 1) snapshot = runtime.step();
    expect(snapshot.wave, snapshot.diagnostic).toBe(2);
    const proxy = snapshot.entities.find(entity => entity.definition.hpOwner);
    const controller = snapshot.entities.find(entity => entity.definition.id === proxy?.definition.hpOwner);
    expect(proxy?.definition.actionFollower?.entity).toBe(controller?.definition.id);
    expect(controller?.definition.occupiesFormation).toBe(false);
    expect(runtime.nodeResult()).toMatchObject({ status: 'pending', wavesCleared: 1 });
  });

  it('binds one Aha with both abilities on Tierce, and retains its field without an Elation unit', () => {
    const elation = session({ stage: 30127123, party: party(1511) });
    const onlyField = session({ stage: 30127123, party: party(1306) });
    expect(elation.definition.profiles.filter(profile => profile.id === 'aha').map(profile => profile.skills.map(s => s.id)))
      .toEqual([['instant', 'cycle']]);
    expect(onlyField.definition.profiles.some(profile => profile.id === 'moc/30150')).toBe(true);
    const outcome = elation.runtime.advance();
    expect(outcome.status, outcome.diagnostic).not.toBe('blocked');
    expect(outcome.entities.filter(unit => unit.definition.id === 'aha')).toHaveLength(1);
    expect(elation.runtime.nodeResult().status).toBe(outcome.status === 'defeat' ? 'lost' : 'pending');
    expect(elation.stage.diagnostics).toEqual([]);
    expect(elation.stage.objective).toEqual({ kind: 'complete-waves', waves: 2, timeLimit: { kind: 'none' } });
  });

  it('combines the 30149 field and performance in the research composition', () => {
    const selected = stageCatalog.lookup(30126122);
    if (!selected.ok) throw new Error('缺少 30126122');
    const result = composePlayerScenario(party(1511), {
      ...composeStage(selected.value), id: 'test-30149', version: '1', points: 3, pointLimit: 5,
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    expect(result.value.profiles.filter(profile => profile.id === 'aha').map(profile => profile.skills.map(s => s.id)))
      .toEqual([['instant', 'fallback', 'natural-fallback']]);
    expect(result.value.opening.filter(step => step.kind === 'spawn' && step.entity.id === 'aha')).toHaveLength(1);
    expect(result.value.fieldListeners?.map(listener => listener.kind)).toEqual(['skillStarted', 'cycleStarted']);
  });

  it('binds the invasion and support activity levels independently', () => {
    const base = { stage: 30127123, party: party(1511) };
    const invasion = (invasionLevel: 1 | 2 | 3, supportLevel: 1 | 2 | 3) => {
      const battle = session({ ...base, activity: { invasionLevel, supportLevel } });
      return battle.definition.nextWaves?.[0]?.opening?.find(step =>
        step.kind === 'modifier' && step.modifier.key === 'gluttony');
    };
    expect(invasion(1, 2)).toBeDefined();
    expect(invasion(1, 2)).toEqual(invasion(1, 3));
    expect(invasion(1, 2)).not.toEqual(invasion(3, 2));
  });

  it('classifies historical stops and keeps the same stage reference when the preset party changes', () => {
    const historical = battleScenarios.map(({ id }) => assembleAcceptancePreset(id));
    expect(historical).toHaveLength(6);
    expect(historical.every(result => result.ok)).toBe(true);
    for (const id of ['break-moc', 'acheron-moc', 'elation-moc', 'remembrance-black-echo-moc']) {
      expect(assembleAcceptancePreset(id)).toMatchObject({ ok: true, diagnostics: [], value: {
        definition: { nodeObjective: { kind: 'complete-waves', waves: 2, timeLimit: { kind: 'none' } } },
      } });
    }
    expect(acceptancePreset('acheron-moc').configuration.stage)
      .toEqual(acceptancePreset('remembrance-black-echo-moc').configuration.stage);
    expect(acceptancePreset('archer-moc').researchStop).toEqual({ kind: 'after-wave', wave: 1 });
    expect(acceptancePreset('remembrance-moc').researchStop).toMatchObject({ kind: 'phase-entry', wave: 2, phase: 2 });
    expect(assembleAcceptancePreset('archer-moc')).toMatchObject({ ok: true, value: { definition: { stopAfterWave: 1 } } });
    expect(assembleAcceptancePreset('remembrance-moc')).toMatchObject({ ok: true,
      value: { definition: { stopAfterPhase: { wave: 2, phase: 2 } } } });
    expect(assemble({ stage: 30126122, party: party(1306) })).toMatchObject({
      ok: false, diagnostics: [{ code: 'STAGE_MECHANISM', contentId: '5034010' }],
    });
  });
});
