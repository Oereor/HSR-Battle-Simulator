// @vitest-environment jsdom

import { expect, it } from 'vitest';
import { mountBattleInspector } from '../../src/app/battle.js';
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
  const node = [...host.querySelectorAll('button')].find((button) => button.textContent === label);
  if (!node) throw new Error(`Missing control ${label}`);
  return node;
}

function field<T extends HTMLInputElement | HTMLTextAreaElement>(host: HTMLElement, label: string): T {
  const node = [...host.querySelectorAll('label')].find((item) => item.firstChild?.textContent === label)
    ?.querySelector<T>('input,textarea');
  if (!node) throw new Error(`Missing field ${label}`);
  return node;
}

it('uses runtime windows and keeps game observations separate from replay inputs', () => {
  const host = document.createElement('div');
  mountBattleInspector(host, definition);
  expect(host.querySelector('.battle-unit[aria-pressed=true]')?.textContent).toContain('测试队员');
  expect(host.querySelector('.battle-inspect')?.textContent).toContain('生命上限');

  buttonByText(host, '推进到输入').click();
  expect(buttonByText(host, '测试普攻')).toBeInstanceOf(HTMLButtonElement);
  field<HTMLInputElement>(host, '游戏读数').value = '97';
  buttonByText(host, '登记读数').click();
  expect(host.querySelector('.battle-evidence')?.textContent).toContain('首次记录差异');
  expect(host.querySelector('.battle-unit[aria-pressed=true]')?.textContent).toContain('HP 100 / 100');

  buttonByText(host, '生成回放').click();
  const transfer = JSON.parse(field<HTMLTextAreaElement>(host, '回放 JSON').value);
  expect(transfer.battle.inputs).toEqual([]);
  expect(transfer.observations).toEqual([expect.objectContaining({ metric: 'hp', observed: 97, simulated: 100 })]);
  buttonByText(host, '重新开战').click();
  expect(host.querySelector('.battle-evidence')?.textContent).not.toContain('首次记录差异');
  buttonByText(host, '读取回放').click();
  expect(buttonByText(host, '测试普攻')).toBeInstanceOf(HTMLButtonElement);
  expect(host.querySelector('.battle-evidence')?.textContent).toContain('首次记录差异');
});

it('shows per-target and total damage for each attack, truncating only after summing', () => {
  const host = document.createElement('div');
  const ally = actor('ally', 'ally');
  const attack: Attack = {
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
  expect(readRow('.battle-inspect', '暴击率')?.children[5]?.textContent).toBe('29.9%');
  expect(readRow('.battle-inspect', '速度')?.children[5]?.textContent).toBe('120');
  buttonByText(host, '推进到输入').click();
  expect(readRow('.battle-attack-damage', '总伤害')?.lastElementChild?.textContent).toBe('0');

  const picker = host.querySelector<HTMLSelectElement>('.battle-attack-damage select')!;
  picker.value = picker.options[2]!.value;
  picker.dispatchEvent(new Event('change'));
  expect(readRow('.battle-attack-damage', '测试敌人')?.lastElementChild?.textContent).toBe('3');
  expect(readRow('.battle-attack-damage', '第二个敌人')?.lastElementChild?.textContent).toBe('1');
  expect(readRow('.battle-attack-damage', '总伤害')?.lastElementChild?.textContent).toBe('5');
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
  buttonByText(host, '推进到输入').click();
  expect(host.querySelector('.battle-overview')?.textContent).toContain('韧性 0 / 160');
  const attackOptions = Array.from(host.querySelectorAll('.battle-attack-damage select option'))
    .map((option) => option.textContent);
  expect(attackOptions).toHaveLength(3);
  expect(attackOptions[1]).toContain('量子击破');
  expect(attackOptions[2]).toContain('普通命中');
  const tracePicker = [...host.querySelectorAll('.battle-records label')]
    .find((label) => label.firstChild?.textContent === '检查点')?.querySelector('select');
  const breakEntry = tracePicker && [...tracePicker.options].find((option) => option.textContent?.includes('量子击破'));
  if (!tracePicker || !breakEntry) throw new Error('缺少独立击破的轨迹选项');
  tracePicker.value = breakEntry.value;
  tracePicker.dispatchEvent(new Event('change'));
  const detail = host.querySelector('.battle-trace-detail');
  expect(detail?.textContent).toContain('"elementMultiplier": 0.5');
  expect(detail?.textContent).toContain('"maxToughnessMultiplier": 4.5');
  expect(detail?.textContent).toContain('"levelBase": 3767.5535');
  expect(detail?.textContent).toMatch(/来源命中 damage:\d+ · damage:\d+/);
});

it('keeps the live multi-ultimate window usable while inspecting and recording a historical action', () => {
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
  for (const text of ['推进到输入', '测试普攻', '推进到输入']) buttonByText(host, text).click();
  expect(host.querySelector('.battle-input h3')?.textContent).toContain('行动后');
  const historyButton = host.querySelector<HTMLButtonElement>('.battle-history [data-selected=false] .battle-row-action')!;
  historyButton.click();
  expect(host.querySelector('.battle-detail-heading')?.textContent).toContain('历史检查点');
  field<HTMLInputElement>(host, '游戏读数').value = '99';
  buttonByText(host, '登记读数').click();
  buttonByText(host, '排入 测试队员 · 测试终结技').click();
  buttonByText(host, '排入 第二队员 · 测试终结技').click();
  expect(host.querySelector('.battle-detail-heading')?.textContent).toContain('历史检查点');
  expect(host.querySelector('.battle-input')?.textContent).toContain('等待请求');
  expect(host.querySelector('.battle-progress')?.textContent).toContain('2 / 5');
  buttonByText(host, '生成回放').click();
  const saved = JSON.parse(field<HTMLTextAreaElement>(host, '回放 JSON').value);
  expect(saved.observations).toEqual([expect.objectContaining({ checkpoint: 'checkpoint:system:opening', simulated: 100 })]);
  expect(saved.battle.inputs.slice(-2).map((input: { window: { id: string } }) => input.window.id))
    .toEqual([saved.battle.endPosition.window.id, saved.battle.endPosition.window.id]);
  buttonByText(host, '读取回放').click();
  buttonByText(host, '继续').click();
  buttonByText(host, '推进到输入').click();
  expect(host.querySelector('.battle-progress')?.textContent).toContain('4 / 5');
});

it('shows three actual Eagles in the live and historical first-wave formation and timeline', () => {
  const host = document.createElement('div');
  mountBattleInspector(host);
  for (const text of ['推进到输入', '穿透黑暗', '推进到输入', '花火', '推进到输入', '降示黎明', '推进到输入']) {
    buttonByText(host, text).click();
  }
  const cards = () => [...host.querySelectorAll('.battle-unit-group.enemy .battle-unit strong')].map(({ textContent }) => textContent);
  const eagleSlots = () => [...host.querySelectorAll('.battle-order > table:first-of-type tbody tr')]
    .filter((row) => row.firstElementChild?.textContent?.startsWith('流星铁鹰'));
  const expectSummons = () => {
    expect(cards()).toEqual(['月夜天马', '正阳狮鹫', '流星铁鹰', '流星铁鹰', '流星铁鹰']);
    expect(eagleSlots()).toHaveLength(3);
  };
  expectSummons();
  buttonByText(host, '进战').click();
  expect(cards()).toEqual(['月夜天马', '正阳狮鹫']);
  expect(eagleSlots()).toHaveLength(0);
  buttonByText(host, '降示黎明').click();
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
  const enemies = () => [...host.querySelectorAll('.battle-unit-group.enemy .battle-unit strong')].map(({ textContent }) => textContent);
  const slots = () => [...host.querySelectorAll('.battle-order > table:first-of-type tbody tr')]
    .map((row) => row.firstElementChild?.textContent);
  for (const text of ['推进到输入', '测试普攻', '推进到输入']) buttonByText(host, text).click();
  expect(enemies()).toEqual(['存活敌人']);
  const hasDefeatedSlot = () => slots().some((name) => name?.startsWith('测试敌人'));
  expect(hasDefeatedSlot()).toBe(false);
  buttonByText(host, '进战').click();
  expect(enemies()).toEqual(['测试敌人', '存活敌人']);
  expect(hasDefeatedSlot()).toBe(true);
});
