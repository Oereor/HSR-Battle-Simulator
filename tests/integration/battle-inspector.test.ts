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
  expect(readRow('.battle-inspect', '暴击率')?.children[4]?.textContent).toBe('29.9%');
  expect(readRow('.battle-inspect', '速度')?.children[4]?.textContent).toBe('120');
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
