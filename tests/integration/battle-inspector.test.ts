// @vitest-environment jsdom

import { flushSync } from 'svelte';
import { expect, it } from 'vitest';
import { createWaveOneDefinition } from '../../src/battle/scene.js';
import { mountBattleInspector } from '../../src/app/battle.js';
import { BattleRuntime } from '../../src/battle/runtime.js';
import type { Attack, BattleDefinition, EntityDefinition } from '../../src/battle/types.js';

function actor(id: string, team: EntityDefinition['team']): EntityDefinition {
  return {
    id, team, name: id === 'ally' ? '测试队员' : '测试敌人', profile: id, level: 80, slot: 1,
    stats: {
      hp: { mode: 'split', convertible: 100, converted: 0, white: 100 },
      spd: { mode: 'split', convertible: team === 'ally' ? 120 : 100, converted: 0, white: 100 },
      def: { mode: 'split', convertible: 1000, converted: 0, white: 1000 },
    },
  };
}

const definition: BattleDefinition = {
  id: 'inspector-test', version: 'test', points: 3, pointLimit: 5,
  entities: [actor('ally', 'ally'), actor('enemy', 'enemy')],
  profiles: [
    { id: 'ally', skills: [{ id: 'basic', name: '测试普攻', category: 'basic', plan: () => [] }] },
    { id: 'enemy', skills: [] },
  ],
  opening: [{ kind: 'heal', source: 'ally', target: 'ally', amount: 10 }],
};

function buttonByText(host: HTMLElement, label: string): HTMLButtonElement {
  flushSync();
  const buttons = [...host.querySelectorAll('button')];
  const node = buttons.find(button => button.textContent?.trim() === label)
    ?? buttons.find(button => button.matches('.choices button') && button.textContent?.trim().endsWith(label))
    ?? buttons.find(button => button.textContent?.trim().startsWith(label + ' '));
  if (!node) throw new Error(`Missing control ${label}`);
  return node;
}

function click(host: HTMLElement, label: string) {
  flushSync(() => buttonByText(host, label).click());
}

function tab(host: HTMLElement, name: string) {
  const button = host.querySelector<HTMLButtonElement>(`[data-tab="${name}"]`)!;
  if (button.getAttribute('aria-expanded') !== 'true') flushSync(() => button.click());
}

function inspect(host: HTMLElement, id: string) {
  flushSync(() => host.querySelector<HTMLButtonElement>(`.combatant[data-entity="${id}"] .info`)!.click());
}

function field<T extends HTMLInputElement | HTMLTextAreaElement>(host: HTMLElement, label: string): T {
  return host.querySelector<T>(`[aria-label="${label}"]`)!;
}

function dropdown(host: HTMLElement, label: string): HTMLSelectElement {
  return host.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
}

function select(dropdown: HTMLSelectElement, value: string): void {
  dropdown.value = value;
  flushSync(() => dropdown.dispatchEvent(new Event('change', { bubbles: true })));
}

it('uses runtime windows and keeps game observations separate from replay inputs', () => {
  const host = document.createElement('div');
  mountBattleInspector(host, definition);
  expect(host.querySelector('.squad .battle-unit')?.textContent).toContain('测试队员');
  inspect(host,'ally');
  expect(host.querySelector('.battle-inspect')?.textContent).toContain('生命上限');

  click(host, '×');
  click(host, '推进到输入');
  expect(buttonByText(host, '测试普攻')).toBeInstanceOf(HTMLButtonElement);
  tab(host, 'observations');
  field<HTMLInputElement>(host, '游戏读数').value = '97';
  click(host, '登记读数');
  expect(host.querySelector('.battle-evidence')?.textContent).toContain('首次记录差异');
  expect(host.querySelector('.squad .battle-unit')?.textContent).toContain('HP 100 / 100');

  tab(host, 'replay');
  click(host, '生成回放');
  const transfer = JSON.parse(field<HTMLTextAreaElement>(host, '回放 JSON').value);
  expect(transfer.battle.inputs).toEqual([]);
  expect(transfer.observations).toEqual([expect.objectContaining({ metric: 'hp', observed: 97, simulated: 100 })]);
  click(host, '战斗设置');
  click(host, '重新开战');
  tab(host, 'observations');
  expect(host.querySelector('.battle-evidence')?.textContent).not.toContain('首次记录差异');
  tab(host, 'replay');
  click(host, '读取回放');
  expect(buttonByText(host, '测试普攻')).toBeInstanceOf(HTMLButtonElement);
  tab(host, 'observations');
  expect(host.querySelector('.battle-evidence')?.textContent).toContain('首次记录差异');
});

it('shows the chosen target of a non-damaging ally skill only after it is cast', () => {
  const host = document.createElement('div');
  const recipient = { ...actor('recipient','ally'), name: '辅助对象', slot: 2, profile: 'enemy' };
  mountBattleInspector(host, {
    ...definition, entities: [...definition.entities, recipient],
    profiles: [{
      id: 'ally', skills: [{
        id: 'heal-ally', name: '测试治疗', category: 'skill',
        targets: () => [{ id: 'recipient', label: '辅助对象' }],
        plan: (_view, caster, target) => target ? [{ kind: 'heal', source: caster, target, amount: 10 }] : [],
      }],
    }, definition.profiles[1]!],
  });
  click(host, '推进到输入');
  click(host, '测试治疗');
  expect(host.querySelector('[data-entity="recipient"][data-target-preview]')).not.toBeNull();
  expect(host.querySelector('[data-skill-cast]')).toBeNull();

  click(host, '辅助对象');
  expect(host.querySelector('[data-skill-cast]')?.textContent).toContain('测试队员 · 测试治疗 → 辅助对象');
  expect(host.querySelector('[data-entity="recipient"][data-skill-target]')).not.toBeNull();
  expect(host.querySelector('[data-entity="recipient"][data-hit-role]')).toBeNull();
});

it('shows per-target and total damage for each attack, truncating only after summing', () => {
  const host = document.createElement('div');
  const ally = actor('ally', 'ally');
  const attack: Attack = {
    estimate: { status: 'extrapolated', scenario: 'archer-moc', basis: '阿哈自然演出 · 25 笑点',
      factor: 1.8, source: '借用录像 A 固定 20' },
    actor: 'ally', label: '多段攻击', category: 'basic', element: 'fire', hits: [
      { targets: ['enemy', 'other'], flat: 3.8, crit: false },
      { targets: ['enemy'], flat: 3.8, crit: false },
    ],
  };
  mountBattleInspector(host, {
    ...definition,
    entities: [
      { ...ally, stats: { ...ally.stats, crit_rate: { mode: 'total', effective: 0.29999 },
        spd: { mode: 'split', white: 100, convertible: 120.9, converted: 0 } } },
      actor('enemy', 'enemy'), { ...actor('other', 'enemy'), profile: 'enemy', name: '第二个敌人' },
    ],
    opening: [{ kind: 'attack', attack }, {
      kind: 'attack', attack: { ...attack, hits: [{ targets: ['other'], flat: 1.8, crit: false }] },
    }],
  });
  const readRow = (selector: string, name: string) =>
    [...host.querySelectorAll(`${selector} tbody tr`)].find((row) => row.firstElementChild?.textContent === name);
  inspect(host,'ally');
  expect(host.querySelector('[data-stat=crit_rate] summary b')?.textContent?.trim()).toBe('29.9%');
  expect(host.querySelector('[data-stat=spd] summary b')?.textContent?.trim()).toBe('120');
  click(host,'×');
  click(host, '推进到输入');
  tab(host,'damage');
  expect(readRow('.battle-attack-damage', '总伤害')?.lastElementChild?.textContent).toBe('0');

  const picker = host.querySelector<HTMLSelectElement>('.battle-attack-damage select')!;
  picker.value = picker.options[2]!.value;
  select(picker,picker.value);
  expect(readRow('.battle-attack-damage', '测试敌人')?.lastElementChild?.textContent).toBe('3');
  expect(readRow('.battle-attack-damage', '第二个敌人')?.lastElementChild?.textContent).toBe('1');
  expect(readRow('.battle-attack-damage', '总伤害')?.lastElementChild?.textContent).toBe('5');
  expect(host.querySelector('.battle-attack-damage')?.textContent).toContain('25 笑点 · 未标定，暂定外推 ×1.8');
});

it('shows independent break damage with precise factors and displayed toughness', () => {
  const host = document.createElement('div');
  const enemy = actor('enemy', 'enemy');
  mountBattleInspector(host, {
    ...definition,
    entities: [actor('ally', 'ally'), {
      ...enemy, toughness: 480, weaknesses: ['quantum'], stats: {
        ...enemy.stats, hp: { mode: 'split', white: 20_000, convertible: 20_000, converted: 0 },
      },
    }],
    opening: [{ kind: 'attack', attack: {
      actor: 'ally', label: '普通命中', category: 'basic', element: 'quantum',
      hits: [{ targets: ['enemy'], flat: 100, toughness: 480, crit: false }],
    } }],
  });
  click(host, '推进到输入');
  expect(host.querySelector('.enemy-field')?.textContent).toContain('韧性 0 / 160');
  tab(host,'damage');
  const attackOptions = Array.from(host.querySelectorAll('.battle-attack-damage select option'))
    .map((option) => option.textContent);
  expect(attackOptions).toHaveLength(3);
  expect(attackOptions[1]).toContain('量子击破');
  expect(attackOptions[2]).toContain('普通命中');
  tab(host,'trace');
  const tracePicker = dropdown(host,'检查点');
  const breakEntry = tracePicker && [...tracePicker.options].find((option) => option.textContent?.includes('量子击破'));
  if (!tracePicker || !breakEntry) throw new Error('缺少独立击破的轨迹选项');
  tracePicker.value = breakEntry.value;
  select(tracePicker,tracePicker.value);
  const detail = host.querySelector('.battle-trace-detail');
  expect(detail?.textContent).toContain('"elementMultiplier": 0.5');
  expect(detail?.textContent).toContain('"maxToughnessMultiplier": 4.5');
  expect(detail?.textContent).toContain('"levelBase": 3767.5535');
  expect(detail?.textContent).toMatch(/来源命中 damage:\d+ · damage:\d+/);
});

it('preserves the multi-ultimate window until returning from a read-only historical action', () => {
  const host = document.createElement('div');
  const profiles = definition.profiles.map((profile) => profile.id === 'ally' ? {
    ...profile, skills: [
      { id: 'basic', name: '测试普攻', category: 'basic' as const, plan: () => [
        { kind: 'points' as const, amount: -1 }, { kind: 'energy' as const, entity: 'ally', amount: 100 },
        { kind: 'energy' as const, entity: 'second', amount: 100 },
      ] },
      { id: 'ultimate', name: '测试终结技', category: 'ultimate' as const, energyCost: 100,
        plan: () => [{ kind: 'points' as const, amount: 1 }] },
    ],
  } : profile);
  mountBattleInspector(host, {
    ...definition, profiles,
    entities: [
      { ...actor('ally', 'ally'), energyMax: 100 },
      { ...actor('ally', 'ally'), id: 'second', name: '第二队员', energyMax: 100, natural: false },
      actor('enemy', 'enemy'),
    ],
  });
  for (const text of ['推进到输入', '测试普攻']) click(host, text);
  expect(host.querySelector('.battle-input h3')?.textContent).toContain('行动后');
  tab(host, 'history');
  const historyButton = host.querySelector<HTMLButtonElement>('.battle-history [data-selected=false] .battle-row-action')!;
  flushSync(() => historyButton.click());
  expect(host.querySelector('.battle-detail-heading')?.textContent).toContain('历史检查点');
  tab(host, 'observations');
  field<HTMLInputElement>(host, '游戏读数').value = '99';
  click(host, '登记读数');
  expect(host.querySelectorAll('[data-ultimate]:not(:disabled)')).toHaveLength(0);
  expect(host.querySelectorAll('[data-ultimate]')).toHaveLength(0);
  click(host, '返回实时');
  click(host, '排入 测试队员 · 测试终结技');
  click(host, '排入 第二队员 · 测试终结技');
  expect(host.querySelector('.battle-input')?.textContent).toContain('等待请求');
  expect(host.querySelector('.battle-progress')?.textContent).toContain('2 / 5');
  tab(host, 'replay');
  click(host, '生成回放');
  const saved = JSON.parse(field<HTMLTextAreaElement>(host, '回放 JSON').value);
  expect(saved.observations).toEqual([expect.objectContaining({ checkpoint: 'checkpoint:system:opening', simulated: 100 })]);
  expect(saved.battle.inputs.slice(-2).map((input: { window: { id: string } }) => input.window.id))
    .toEqual([saved.battle.endPosition.window.id, saved.battle.endPosition.window.id]);
  tab(host, 'replay');
  click(host, '读取回放');
  click(host, '继续');
  expect(host.querySelector('.battle-progress')?.textContent).toContain('4 / 5');
});

it('shows three actual Eagles in the live and historical first-wave formation and timeline', () => {
  const host = document.createElement('div');
  mountBattleInspector(host, createWaveOneDefinition());
  for (const text of ['推进到输入', '穿透黑暗', '花火', '降示黎明']) {
    click(host, text);
  }
  const cards = () => [...host.querySelectorAll('.enemy-field .battle-unit strong')].map(({ textContent }) => textContent);
  const eagleSlots = () => [...host.querySelectorAll('.natural .turn strong')]
    .filter((row) => row.textContent?.startsWith('流星铁鹰'));
  const expectSummons = () => {
    expect(cards()).toEqual(['流星铁鹰', '流星铁鹰', '月夜天马', '正阳狮鹫', '流星铁鹰']);
    expect(eagleSlots()).toHaveLength(3);
  };
  expectSummons();
  tab(host,'history');
  click(host, '进战');
  expect(cards()).toEqual(['月夜天马', '正阳狮鹫']);
  expect(eagleSlots()).toHaveLength(0);
  click(host, '降示黎明');
  expect(host.querySelector('.battle-detail-heading')?.textContent).toContain('历史检查点');
  expectSummons();
});

it('filters defeated enemies from the unit panel while keeping earlier checkpoints inspectable', () => {
  const host = document.createElement('div');
  const defeated = actor('enemy', 'enemy');
  const survivor = { ...defeated, id: 'survivor', name: '存活敌人' };
  mountBattleInspector(host, {
    ...definition, enemyCapacity: 2, entities: [actor('ally', 'ally'), defeated, survivor],
    profiles: definition.profiles.map((profile) => profile.id === 'ally' ? {
      ...profile, skills: [{ id: 'basic', name: '测试普攻', category: 'basic',
        plan: () => [{ kind: 'loseHp', source: 'ally', target: defeated.id, amount: 100 }] }],
    } : profile),
  });
  const enemies = () => [...host.querySelectorAll('.enemy-field .battle-unit strong')].map(({ textContent }) => textContent);
  const slots = () => [...host.querySelectorAll('.natural .turn strong')]
    .map((row) => row.textContent);
  for (const text of ['推进到输入', '测试普攻']) click(host, text);
  expect(enemies()).toEqual(['存活敌人']);
  const hasDefeatedSlot = () => slots().some((name) => name?.startsWith('测试敌人'));
  expect(hasDefeatedSlot()).toBe(false);
  tab(host,'history');
  click(host, '进战');
  expect(enemies()).toEqual(['测试敌人', '存活敌人']);
  expect(hasDefeatedSlot()).toBe(true);
});

it('keeps the selected input checkpoint, resources and enemy effects tied to one historical revision', () => {
  const host = document.createElement('div');
  const summon = (id: string): EntityDefinition => ({
    ...actor(id, 'ally'), name: '同名忆灵', summoner: 'ally', profile: 'servant', selectable: false, natural: false,
  });
  const battleDefinition: BattleDefinition = {
    ...definition,
    entities: [...definition.entities.map((entity) => entity.id === 'enemy'
      ? { ...entity, natural: false, toughness: 60, weaknesses: ['ice'] as const, resistances: { ice: 0.2 } } : entity),
    summon('servant:1'), summon('servant:2')],
    profiles: [
      { id: 'ally', skills: [{ id: 'basic', name: '测试普攻', category: 'basic', plan: () => [
        { kind: 'counter', entity: 'servant:1', key: 'charge', amount: 5 },
        { kind: 'removeModifier', id: 'vulnerable', reason: 'testExpired' },
        { kind: 'loseHp', target: 'enemy', source: 'ally', amount: 20 },
      ] }] }, definition.profiles[1]!,
      { id: 'servant', skills: [], inspection: (owner, subject, view) => owner === subject ? {
        resources: [{ id: 'charge', name: '忆质', holder: owner, max: 12,
          value: view.entities.find(({ definition }) => definition.id === owner)?.counters.charge ?? 0 }],
      } : {} },
    ],
    opening: [
      { kind: 'counter', entity: 'servant:1', key: 'charge', amount: 3 },
      { kind: 'counter', entity: 'servant:2', key: 'charge', amount: 6 },
      { kind: 'modifier', modifier: { id: 'vulnerable', key: 'vulnerable', name: '敌方易伤', holder: 'enemy', source: 'ally',
        damageTaken: { vulnerabilities: 0.18 }, lifetime: { entity: 'enemy', turns: 2 } } },
      { kind: 'modifier', modifier: { id: 'external', key: 'external', name: '外部计时', holder: 'enemy', source: 'ally',
        lifetime: { entity: 'ally', turns: 8 } } },
      { kind: 'modifier', modifier: { id: 'halo', key: 'halo', name: '光环', holder: 'enemy', source: 'ally', parent: 'external' } },
      { kind: 'modifier', modifier: { id: 'background', key: 'background', name: '内部标记', holder: 'enemy', source: 'ally', visible: false } },
    ],
  };
  mountBattleInspector(host, battleDefinition);
  click(host, '推进到输入');
  tab(host,'history');
  const checkpoints = dropdown(host, '历史检查点');
  const early = [...checkpoints.options].find((option) => option.value.startsWith('checkpoint:window:'))?.value;
  expect(early).toBeDefined();
  for (const label of ['测试普攻']) click(host, label);
  inspect(host,'ally');
  const picker = dropdown(host, '检查目标');
  const targetPanel = host.querySelector('.battle-inspect')!;
  select(picker, 'servant:1');
  expect(targetPanel.textContent).toContain('忆质 8 / 12');

  select(checkpoints, early!);
  expect([...picker.options].filter((option) => option.textContent?.includes('同名忆灵')).map((option) => option.textContent))
    .toEqual(['同名忆灵 · servant:1', '同名忆灵 · servant:2']);
  expect(targetPanel.textContent).toContain('忆质 3 / 12');
  select(picker, 'servant:2');
  expect(targetPanel.textContent).toContain('忆质 6 / 12');
  select(picker, 'enemy');
  expect(targetPanel.textContent).toContain('生命值 100 / 100');
  expect(targetPanel.textContent).toContain('韧性 20 / 20');
  expect(targetPanel.querySelector('.weaknesses')?.textContent).toMatch(/弱点\s+冰/);
  expect(targetPanel.querySelector('.battle-target-effects')?.textContent?.match(/剩余 \d+ 回合/g)).toEqual(['剩余 2 回合']);
  expect(targetPanel.textContent).toContain('余量 8');
  expect(targetPanel.querySelector('.battle-target-effects')?.textContent).toContain('敌方易伤');
  expect(targetPanel.querySelector('.battle-target-effects')?.textContent).toContain('易伤 18.0%');
  expect(targetPanel.querySelector('.battle-target-effects')?.textContent).not.toContain('内部标记');
  expect(targetPanel.textContent).toContain('内部持续效果');
  expect(host.querySelector('.past')?.getAttribute('data-checkpoint')).toBe(early);
  expect(host.querySelector('.controls [data-option]')).toBeNull();
  click(host, '返回实时');
  expect(targetPanel.textContent).toContain('生命值 80 / 100');
  expect(targetPanel.querySelector('.battle-target-effects')?.textContent).not.toContain('敌方易伤');

  const runtime = new BattleRuntime(battleDefinition);
  const snapshot = runtime.advance();
  const liveReplay = runtime.exportReplay();
  const historical = runtime.inspectEntity('enemy', `checkpoint:${snapshot.window!.id}`);
  expect(historical.revision).toBe(snapshot.revision);
  expect(historical.attributes).toEqual(runtime.inspect('enemy'));
  expect(runtime.exportReplay()).toEqual(liveReplay);
  const restored = BattleRuntime.replay(battleDefinition, liveReplay);
  expect(restored.inspectionCheckpoints()).toEqual(runtime.inspectionCheckpoints());
  expect(restored.inspectEntity('enemy', `checkpoint:${snapshot.window!.id}`)).toEqual(historical);
});

it('selects a registered scenario when importing its replay and preserves strict version checks', () => {
  const host = document.createElement('div');
  const alternate = { ...definition, id: 'inspector-alternate', version: 'test-alternate', points: 1 };
  mountBattleInspector(host, {
    scenarios: [{ id: definition.id, label: '场景甲' }, { id: alternate.id, label: '场景乙', location: '测试关卡' }],
    createDefinition: (id) => {
      if (id === definition.id) return definition;
      if (id === alternate.id) return alternate;
      throw new Error('未知场景');
    },
  });
  const scenario = dropdown(host, '场景');
  expect(host.querySelector('.battle-progress')?.textContent).toContain('3 / 5');
  select(scenario, alternate.id);
  expect(host.querySelector('.battle-progress')?.textContent).toContain('1 / 5');
  expect(host.querySelector('.battle-location')?.textContent).toBe('测试关卡');
  tab(host, 'replay');
  click(host, '生成回放');
  const transfer = JSON.parse(field<HTMLTextAreaElement>(host, '回放 JSON').value);
  select(scenario, definition.id);
  tab(host, 'replay');
  click(host, '读取回放');
  expect(scenario.value).toBe(alternate.id);
  expect(host.querySelector('.battle-progress')?.textContent).toContain('1 / 5');
  field<HTMLTextAreaElement>(host, '回放 JSON').value = JSON.stringify({ ...transfer, battle: { ...transfer.battle, version: 'old' } });
  tab(host, 'replay');
  click(host, '读取回放');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain('版本');
  expect(scenario.value).toBe(alternate.id);
});

it('真实场景的注册名与旧回放标识分离，跨场景导入仍展示漆黑残响', async () => {
  const { battleScenarios, createScenarioDefinition } = await import('../../src/battle/scene.js');
  const host = document.createElement('div');
  mountBattleInspector(host, { scenarios: battleScenarios, createDefinition: createScenarioDefinition });
  const scenario = dropdown(host, '场景');
  expect(scenario.value).toBe('archer-moc');
  select(scenario, 'break-moc');
  expect(scenario.value).toBe('break-moc');
  tab(host, 'replay');
  click(host, '生成回放');
  select(scenario, 'remembrance-moc');
  expect(scenario.value).toBe('remembrance-moc');
  tab(host, 'replay');
  click(host, '读取回放');
  expect(scenario.value).toBe('break-moc');
  expect(host.querySelector('.battle-location')?.textContent).toContain('漆黑残响');
  expect(host.textContent).toContain('流萤');
});
