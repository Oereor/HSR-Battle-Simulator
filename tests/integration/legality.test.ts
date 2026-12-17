import { expect, it } from 'vitest';
import { BattleRuntime, battleScenarios, createScenarioDefinition, scenarioTeam } from '../../src/index.js';

const roster = new Map(battleScenarios.flatMap(({ id }) => scenarioTeam(id).map(m => [m.actor, id] as const)));
it('覆盖全部注册角色', () => expect(roster.size).toBe(18));

for (const [actor, id] of roster) {
  it(actor + ' 空资源、无形态时拒绝越权施放与目标', () => {
    const source = createScenarioDefinition(id);
    const def = { ...source, opening: [], points: 0,
      entities: source.entities.map(e => ({ ...e, natural: e.id === actor, initialEnergy: 0 })) };
    const battle = new BattleRuntime(def);
    const state = battle.advance();
    expect(state.window).toMatchObject({ kind: 'skill', actor });
    const w = state.window!;
    expect(w.options.map(o => o.id)).toEqual(['evernight', 'castorice'].includes(actor) ? ['basic', 'skill'] : ['basic']);
    const replay = battle.exportReplay();
    const history = battle.history();
    expect(battle.ultimateOptions().filter(u => u.actor === actor)).toEqual([]);
    for (const skill of ['ultimate', 'enhancedUltimate', 'extraSkill', 'basic']) {
      expect(() => battle.queueUltimate(actor, skill, w.id)).toThrow();
    }
    for (const choice of ['enhancedBasic', 'enhancedSkill', 'extraSkill', 'ultimate', 'elation', 'continue']) {
      expect(() => battle.submit(w.id, choice)).toThrow();
    }
    expect(battle.snapshot()).toEqual(state);
    expect(battle.exportReplay()).toEqual(replay);
    expect(battle.history()).toEqual(history);
    battle.submit(w.id, 'basic');
    const target = battle.advance().window!;
    expect(target.kind).toBe('target');
    expect(() => battle.submit(target.id, actor)).toThrow();
    expect(() => battle.submit(w.id, 'basic')).toThrow();
    battle.submit(target.id, target.options[0]!.id);
    expect(battle.advance().diagnostic).toBeUndefined();
    const blocked = new BattleRuntime({ ...def, opening: [{ kind: 'modifier', modifier: {
      id: 'control', key: 'control', name: '控制', holder: actor, source: actor, blocksAction: true,
    } }, { kind: 'choose', input: 'player', label: '控制期间', options: () => [{ id: 'go', label: '继续' }],
      select: () => [] }], entities: def.entities.map(e => ({ ...e, initialEnergy: e.energyMax ?? 0 })) });
    expect(blocked.advance().window?.label).toBe('控制期间');
    expect(blocked.snapshot().modifiers.some(m => m.id === 'control')).toBe(true);
    expect(blocked.ultimateOptions().some(u => u.actor === actor)).toBe(false);
  });
}
