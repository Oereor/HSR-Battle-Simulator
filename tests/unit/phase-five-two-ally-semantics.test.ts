import { describe, expect, it } from 'vitest';
import { BattleRuntime, createScenarioDefinition, createWaveOneDefinition, openingPreset } from '../../src/index.js';
import { composeScenario } from '../../src/battle/composition.js';
import { profileRegistry } from '../../src/battle/profiles/allies.js';
import breakMoc from '../../src/battle/data/break-moc.json' with { type: 'json' };
import type { PlayerData } from '../../src/battle/scene-types.js';
import type { EntityDefinition, Fact } from '../../src/battle/types.js';
import { continuePostActions } from '../fixtures/battle-input.js';

describe('Phase 5.2 角色结算', () => {
  it('Archer 在没有主目标时优先追击原攻击仍存活的受击者', () => {
    const definition = createWaveOneDefinition();
    const battle = new BattleRuntime({ ...definition, opening: [
      { kind: 'counter', entity: 'archer', key: 'charge', amount: 1, set: true },
      { kind: 'attack', attack: { actor: 'cerydra', label: '没有主目标的测试攻击', category: 'skill',
        element: 'wind', hits: [{ targets: ['griffin'], scaling: { stat: 'atk', ratio: 0.01 } }] } },
    ] }, { mode: 'seeded', seed: 1 });

    const snapshot = battle.advance();
    expect(snapshot.window?.label).not.toBe('心眼（真）·目标');
    expect(battle.history().find(event => event.kind === 'decision' && event.label === '心眼（真）·目标')?.detail)
      .toMatchObject({ selected: 'griffin', options: [{ id: 'griffin' }] });
  });

  it('刻律德菈没有军功受体时在终结技群伤前授予一号位', () => {
    const definition = createWaveOneDefinition();
    const cerydra = definition.entities.find(({ id }) => id === 'cerydra')!;
    const battle = new BattleRuntime({ ...definition, opening: [], entities: [
      { ...cerydra, initialEnergy: cerydra.energyMax! },
      ...definition.entities.filter(({ id }) => id !== cerydra.id),
    ] });

    battle.queueUltimate('cerydra', 'ultimate', battle.advance().window!.id);
    continuePostActions(battle);
    const history = battle.history();
    const merit = history.find(({ kind, label, detail }) => kind === 'event' && label === 'modifierAdded' &&
      (detail as Fact).actor === 'cerydra');
    const damage = history.find(({ kind, label }) => kind === 'damage' && label === '世事如棋，四步堪杀');
    const slotOne = definition.entities.find(({ slot, team }) => team === 'ally' && slot === 1);
    expect((merit?.detail as Fact | undefined)?.target).toBe(slotOne?.id);
    expect(battle.snapshot().modifiers.find(({ key }) => key === 'military-merit')?.holder).toBe(slotOne?.id);
    expect(merit?.sequence).toBeLessThan(damage!.sequence);
  });

  it('真珠群疗完毕后按当时的生命比例选择追加治疗目标', () => {
    const definition = createScenarioDefinition('elation-moc', { opening: openingPreset('elation-moc', 'none') });
    const battle = new BattleRuntime({ ...definition, fieldListeners: [], entities: definition.entities.map(unit => {
      const hp = unit.id === 'sparxie' ? 10000 : unit.id === 'aeon-aha' ? 50000 : undefined;
      return { ...unit, natural: unit.id === 'pearl', initialAgRatio: unit.id === 'pearl' ? 0 : 1,
        ...(hp === undefined ? {} : { stats: { ...unit.stats, hp: { mode: 'split', white: hp, convertible: hp, converted: 0 } } }),
      };
    }), opening: [
      { kind: 'loseHp', source: 'pearl', target: 'sparxie', amount: 9000 },
      { kind: 'loseHp', source: 'pearl', target: 'aeon-aha', amount: 44500 },
    ] });

    const input = battle.advance().window!;
    expect(input.actor).toBe('pearl');
    battle.submit(input.id, 'skill');
    battle.advance();
    const healed = battle.history().filter(({ kind, label, detail }) =>
      kind === 'event' && label === 'healed' && (detail as Fact).actor === 'pearl').map(({ detail }) => (detail as Fact).target);
    expect(healed.filter(target => target === 'sparxie')).toHaveLength(1);
    expect(healed.filter(target => target === 'aeon-aha')).toHaveLength(2);
    expect(healed.at(-1)).toBe('aeon-aha');
  });

  it('风堇先给小伊卡叠加晨曦，再发布治疗事实和记账', () => {
    const definition = createWaveOneDefinition();
    const battle = new BattleRuntime({ ...definition, opening: [], entities: definition.entities.map(entity => ({
      ...entity, natural: entity.id === 'hyacine', initialAgRatio: entity.id === 'hyacine' ? 0 : 1,
    })) });
    const input = battle.advance().window!;
    expect(input.actor).toBe('hyacine');
    battle.submit(input.id, 'skill');
    continuePostActions(battle);

    const history = battle.history();
    const snapshot = battle.snapshot();
    const spirit = snapshot.entities.find(({ definition }) => definition.summoner === 'hyacine');
    const effect = snapshot.modifiers.find(({ key }) => key === 'dawn-healing');
    expect(effect?.holder).toBe(spirit?.definition.id);
    const dawn = history.find(({ kind, label, detail }) => kind === 'event' && label === 'modifierAdded' &&
      (detail as { modifier?: string }).modifier === effect?.id);
    const heals = history.filter(({ kind, label, detail }) => kind === 'event' && label === 'healed' &&
      (detail as Fact).actor === 'hyacine');
    expect(dawn?.sequence).toBeLessThan(heals[0]!.sequence);
    expect(snapshot.entities.find(({ definition }) => definition.id === 'hyacine')?.counters['ica-healing']).toBeCloseTo(
      heals.reduce((total, { detail }) => total + ((detail as Fact).nominalAmount ?? 0), 0));
  });

  it('大丽花只有自己时给新入场的盟友补上共舞者，已经有舞伴时保留', () => {
    const build = breakMoc.players.find(({ avatarId }) => avatarId === 1321) as PlayerData;
    const unit = (id: string, team: EntityDefinition['team'], slot: number): EntityDefinition => ({
      id, name: id, profile: 'synthetic', team, slot, level: 80, natural: false,
      stats: { hp: { mode: 'total', effective: 10000 }, spd: { mode: 'total', effective: 100 },
        break_dmg: { mode: 'total', effective: slot } },
    });
    const scene = composeScenario(profileRegistry, {
      id: 'dahlia-recruit', version: '1', party: [{ build, slot: 1 }], points: 3, pointLimit: 5,
      enemies: [unit('enemy', 'enemy', 1)], enemyProfiles: [{ id: 'synthetic', skills: [] }],
    });
    const battle = new BattleRuntime({ ...scene, opening: [...scene.opening ?? [],
      { kind: 'spawn', entity: unit('first-arrival', 'ally', 2) },
      { kind: 'spawn', entity: unit('second-arrival', 'ally', 3) },
    ] });

    const snapshot = battle.advance();
    expect(snapshot.diagnostic).toBeUndefined();
    expect(snapshot.modifiers.filter(({ key }) => key === 'dahlia-dancer').map(({ holder }) => holder))
      .toEqual([build.id, 'first-arrival']);
  });
});
