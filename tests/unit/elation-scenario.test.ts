import { expect, it } from 'vitest';
import { battleScenarios, createScenarioDefinition, openingPreset, scenarioTeam } from '../../src/battle/scene.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import { punchline } from '../../src/battle/profiles/elation.js';

it('registers the confirmed four-member node-three party and two waves', () => {
  expect(battleScenarios.find(scene => scene.id === 'elation-moc')).toMatchObject({
    replayId: 'moc-1037-5612-3-elation', location: '漆黑残响 · 12 层节点三 · 两波',
  });
  expect(scenarioTeam('elation-moc').map(player => player.actor)).toEqual([
    'silver-wolf-lv999', 'sparxie', 'aeon-aha', 'pearl',
  ]);
  const definition = createScenarioDefinition('elation-moc', { opening: openingPreset('elation-moc', 'none') });
  expect(definition.entities.map(entity => entity.id)).toEqual([
    'silver-wolf-lv999', 'sparxie', 'aeon-aha', 'pearl', 'celestial', 'reveler',
  ]);
  expect(definition.nextWaves?.[0]?.entities.map(entity => entity.id)).toEqual(['pam-king']);
  expect(definition.nextWaves?.[0]?.opening?.some(step => step.kind === 'spawn' && step.entity.id === 'pam-order')).toBe(true);
  const aha = definition.profiles.filter(profile => profile.id === 'aha');
  expect(aha).toHaveLength(1);
  expect(aha[0]!.skills.map(skill => skill.id)).toEqual(['instant', 'cycle']);
  expect(definition.opening.filter(step => step.kind === 'spawn' && step.entity.id === 'aha')).toHaveLength(1);
});

it('opens with one shared Aha action-bar actor and one punchline per Elation member', () => {
  const runtime = new BattleRuntime(createScenarioDefinition('elation-moc', {
    opening: openingPreset('elation-moc', 'none'),
  }));
  const state = runtime.advance();
  expect(state.diagnostic).toBeUndefined();
  expect(state.entities.filter(entity => entity.definition.id === 'aha')).toHaveLength(1);
  expect(state.fieldResources?.[punchline]).toBe(4);
  const pearl = state.modifiers.filter(m => m.holder === 'pearl' && m.key === 'elation/echo');
  expect(pearl).toHaveLength(1);
  expect(pearl[0]?.id).toBe('elation/echo/pearl/permanent');
  expect(pearl[0]?.lifetime).toBeUndefined();
  expect(pearl[0]?.stacks).toBeGreaterThanOrEqual(20);
  expect(state.window).toBeDefined();
});

it('真珠终结技拒绝自己、敌方与中立单位，拒绝后仍能选择队友', () => {
  const def = createScenarioDefinition('elation-moc');
  const battle = new BattleRuntime({ ...def, entities: def.entities.map(e =>
    e.id === 'pearl' ? { ...e, initialEnergy: e.energyMax! } : e) });
  battle.queueUltimate('pearl', 'ultimate', battle.advance().window!.id);
  let state = battle.advance();
  if (state.window?.options.some(o => o.id === 'continue')) {
    battle.submit(state.window.id, 'continue');
    state = battle.advance();
  }
  const window = state.window!;
  expect(window.kind).toBe('target');
  const before = battle.exportReplay();
  for (const invalid of ['pearl', 'aha', 'celestial']) {
    expect(() => battle.submit(window.id, invalid)).toThrow();
    expect(battle.snapshot()).toEqual(state);
    expect(battle.exportReplay()).toEqual(before);
  }
  battle.submit(window.id, 'silver-wolf-lv999');
  expect(battle.advance().diagnostic).toBeUndefined();
});
