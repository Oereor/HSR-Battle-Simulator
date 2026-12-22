import inputs from '../fixtures/functional-inputs.json' with { type: 'json' };
import { it, expect } from 'vitest';
import { play as playBreak } from '../../scenarios/break-moc/functional.mjs';
import { play as playRemembrance } from '../../scenarios/remembrance-black-echo-moc/functional.mjs';
import { BattleRuntime, battleScenarios, createScenarioDefinition } from '../../src/index.js';
import { checkSnapshot, checkTrace } from './invariants.js';

function playElation(battle: BattleRuntime) {
  const preferred = ['enhancedSkill', 'enhancedBasic', 'skill', 'basic'];
  for (let input = 0; input < 800; input++) {
    const state = battle.advance();
    checkSnapshot(state);
    const window = state.window;
    if (!window) return;
    const ultimate = battle.ultimateOptions()[0];
    if (ultimate) battle.queueUltimate(ultimate.actor, ultimate.skill, window.id);
    else {
      const choices = window.options.map(option => option.id);
      const selected = window.kind === 'skill' ? preferred.find(id => choices.includes(id)) : undefined;
      battle.submit(window.id, selected ?? choices[0]!);
    }
  }
  throw new Error('欢愉队未在固定操作策略的预算内结算');
}

for (const { id } of battleScenarios) {
  it(id + ' 逐窗检查状态与事件，终局拒绝输入', () => {
    const definition = createScenarioDefinition(id);
    const battle = new BattleRuntime(definition);
    if (id === 'break-moc') playBreak(battle, checkSnapshot);
    else if (id === 'remembrance-moc' || id === 'remembrance-black-echo-moc') playRemembrance(battle, checkSnapshot);
    else if (id === 'elation-moc') playElation(battle);
    else {
      for (const input of inputs[id]) {
        if (Array.isArray(input) && input[2] === 'immediate') {
          battle.queueUltimate(input[0]!, input[1]!);
          continue;
        }
        const state = battle.advance();
        checkSnapshot(state);
        const w = state.window!;
        if (Array.isArray(input)) battle.queueUltimate(input[0]!, input[1]!, w.id);
        else battle.submit(w.id, input);
      }
    }
    const s = battle.advance();
    checkSnapshot(s);
    expect(s.status).toBe(id === 'archer-moc' ? 'waveCleared' : id === 'remembrance-moc' ? 'scenarioCompleted' : 'victory');
    if (['break-moc', 'acheron-moc', 'elation-moc', 'remembrance-black-echo-moc'].includes(id)) {
      expect(battle.nodeResult()).toMatchObject({ status: 'won', wavesCleared: 2, cycle: s.cycle, actionValue: s.av });
    } else expect(battle.nodeResult().status).not.toBe('won');
    checkTrace(battle.history());
    const replay = battle.exportReplay();
    if (id === 'elation-moc') {
      expect(s.wave).toBe(2);
      expect(s.entities.find(e => e.definition.id === 'pam-king')?.phase).toBe(2);
      expect(BattleRuntime.replay(definition, JSON.parse(JSON.stringify(replay))).snapshot()).toEqual(s);
    }
    expect(() => battle.submit('stale', 'continue')).toThrow();
    expect(() => battle.queueUltimate(definition.entities[0]!.id, 'ultimate')).toThrow();
    expect(battle.advance()).toEqual(s);
    expect(battle.step()).toEqual(s);
    expect(battle.exportReplay()).toEqual(replay);
  }, 60000);
}
