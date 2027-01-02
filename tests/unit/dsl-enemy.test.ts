import { describe, expect, it } from 'vitest';
import { createRuleEnemy } from '../../src/battle/dsl/enemy.js';
import { compileRules } from '../../src/battle/dsl/rules.js';
import { enemyCandidates } from '../../src/battle/enemy-ai.js';
import { BattleState } from '../../src/battle/state.js';
import { createScenarioDefinition } from '../../src/index.js';

const rule = (value: unknown) => ['@rule', { params: ['view', 'actor'], steps: [{ yield: value }] }];
const moduleFor = (value: unknown) => ({
  dslVersion: 2, id: 'test-enemy', constants: {}, entries: { bind: 'main' },
  templates: { main: { params: ['data'], steps: [{ yield: value }] } },
});
const move = (id: string, ai: unknown) => ({ id, name: id, category: 'skill', ai, plan: rule([]) });
const view = new BattleState(createScenarioDefinition('archer-moc')).view();

describe('敌方声明的绑定与决策', () => {
  it('先按条件筛选，再取最高优先级，同级保留原顺序，仅在实际计划中产生状态转移', () => {
    const input = { enabled: true, next: 4 };
    const ai = { when: rule('$data.enabled'), priority: 2, transition: { key: 'cycle', next: rule('$data.next') } };
    const engine = createRuleEnemy(moduleFor({ id: 'enemy', skills: [
      move('never', { when: rule(false), priority: 8, required: true }),
      move('fallback', { when: rule(true) }), move('b', ai), move('a', ai),
    ] }));
    const profile = engine.profile('bind', input);
    input.enabled = false;
    input.next = 9;
    const other = engine.profile('bind', input);
    expect(other.inputKey).not.toBe(profile.inputKey);
    expect(profile.skills[0]!.legal!(view, 'enemy')).toBe(false);
    const selected = enemyCandidates(profile.skills, view, 'enemy');
    expect(selected.map(s => s.id)).toEqual(['b', 'a']);
    expect(enemyCandidates(profile.skills, view, 'enemy')).toEqual(selected);
    expect(enemyCandidates(other.skills, view, 'enemy').map(s => s.id)).toEqual(['fallback']);
    expect(selected[0]!.plan(view, 'enemy')).toEqual([{ kind: 'counter', entity: 'enemy', key: 'cycle', amount: 4, set: true }]);
  });

  it.each([{}, { when: 1 }, { when: rule(true), priority: '1' }, { when: rule(true), required: 1 },
    { when: rule(true), transition: { key: '', next: rule(0) } }, { when: rule(true), transition: { key: 'id' } },
  ])('拒绝错误的 AI 记录 %#', ai => {
    expect(() => createRuleEnemy(moduleFor({ id: 'x', skills: [move('bad', ai)] })).profile('bind')).toThrow(/决策无效/);
  });

  it('保护站位顺序，释放指定单位后再计算剩余容量', () => {
    const units = view.entities.filter(unit => unit.definition.team === 'enemy');
    const result = compileRules(moduleFor([
      ['@call', 'availableEnemySlots', '$data', 5, ['$data.0.definition.id']],
      ['@indexOf', '$data', '$data.0'], ['@indexOf', '$data', null],
      ['@isSafeInteger', 1], ['@isSafeInteger', 1.5],
    ])).run('bind', units);
    expect(result).toEqual([6 - units.length, 0, -1, true, false]);
  });

  it.each([
    { kind: 'cancelRequest', id: 'r', reason: 'cancelled' },
    { kind: 'breakDelay', targets: [], reason: 'base' },
    { kind: 'lockToughness', entity: 'x', locked: true },
    { kind: 'restoreToughness', entity: 'x' },
    { kind: 'depleteToughness', entity: 'x', source: 'y' },
    { kind: 'selfBreak', target: 'x', element: 'fire' },
    { kind: 'exitBreak', target: 'x' },
  ])('校验 $kind 的必需字段', record => {
    expect(compileRules(moduleFor(record)).run('bind')).toEqual(record);
    for (const key of Object.keys(record).filter(k => k !== 'kind')) {
      const partial = Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
      expect(() => compileRules(moduleFor(partial))).toThrow(record.kind + ' 缺少 ' + key);
    }
  });
});
