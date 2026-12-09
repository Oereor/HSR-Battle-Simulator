// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest';
import example from '../../examples/basic-damage.json' with { type: 'json' };
import { mountCalculator } from '../../src/app/main.js';
import { assertDamageRequest, calculateDamage } from '../../src/index.js';

function byText<T extends Element>(selector: string, text: string, scope: ParentNode = document): T {
  const node = [...scope.querySelectorAll<T>(selector)].find(item => item.textContent?.trim() === text);
  if (!node) throw new Error(`Missing ${selector}: ${text}`);
  return node;
}

function click(text: string, scope?: ParentNode) {
  byText<HTMLButtonElement>('button', text, scope).click();
}

function field<T extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
  label: string, scope: ParentNode = document, index = 0,
): T {
  const labels = [...scope.querySelectorAll('label')].filter(node => node.firstElementChild?.textContent === label);
  const node = labels[index]?.querySelector<T>('input,select,textarea');
  if (!node) throw new Error(`Missing field: ${label}`);
  return node;
}

function input(node: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
}

function group(title: string, scope?: ParentNode): HTMLElement {
  const node = byText('legend', title, scope).parentElement;
  if (!node) throw new Error(`Missing fieldset: ${title}`);
  return node;
}

function jsonField() {
  return field<HTMLTextAreaElement>('计算请求或实测记录 JSON');
}

function resultFromExport(): unknown {
  click('生成记录 JSON');
  return JSON.parse(jsonField().value);
}

describe('Web 验证工具', () => {
  beforeEach(() => {
    const host = document.createElement('div');
    document.body.replaceChildren(host);
    mountCalculator(host);
  });

  it('载入 6480 理论示例并显示可核对的乘区', () => {
    expect(document.querySelector('#final-damage')?.textContent).toBe('6,480');
    expect(byText('th', '防御').parentElement?.textContent).toContain('有效 DEF 1,000');
    expect(byText('th', '抗性').parentElement?.textContent).toContain('有效抗性 20%');
    expect(byText('th', '合并免伤').parentElement?.textContent).toContain('未触发 1% 下限');
    assertDamageRequest(example);
    expect(resultFromExport()).toMatchObject({ request: example, result: calculateDamage(example) });
  });

  it('添加、命名、删除修正项，并将百分数转换一次', () => {
    const boosts = group('增伤');
    click('添加增伤效果', boosts);
    input(field('名称（选填）', boosts, 1), '新效果');
    input(field('增伤比例', boosts, 1), '20');
    expect(document.querySelector('#final-damage')?.textContent).toBe('—');
    expect(byText<HTMLButtonElement>('button', '生成记录 JSON').disabled).toBe(true);
    click('计算伤害');
    expect(resultFromExport()).toMatchObject({
      request: { boosts: [{ value: 0.5 }, { name: '新效果', value: 0.2 }] },
      result: { boost: { multiplier: 1.7 }, damage: expect.closeTo(7344, 9) },
    });
    const deleteButtons = boosts.querySelectorAll<HTMLButtonElement>('button[aria-label="删除增伤效果"]');
    deleteButtons[1]?.click();
    click('计算伤害');
    expect(document.querySelector('#final-damage')?.textContent).toBe('6,480');
  });

  it('按施加顺序采用最新虚弱，填入显式的普通敌人 DEF', () => {
    const weaken = group('虚弱 · 按施加顺序');
    click('添加虚弱效果', weaken);
    input(field('虚弱比例', weaken), '30');
    click('添加虚弱效果', weaken);
    input(field('虚弱比例', weaken, 1), '20');
    input(field('普通敌人等级（选填）'), '110');
    click('填入基础 DEF');
    expect(field('目标基础 DEF').value).toBe('1200');
    click('计算伤害');
    expect(resultFromExport()).toMatchObject({
      request: { effectiveWeaken: 0.2, defense: { base: 1200 } },
      result: { weaken: { multiplier: 0.8 } },
    });
  });

  it('显示防御、抗性截断及免伤下限', () => {
    const params = { ...example, defense: { base: 1000, reductions: [{ value: 1.4 }] },
      resistance: { base: 1.2 }, reductions: [{ value: 0.989 }] };
    input(jsonField(), JSON.stringify(params));
    click('导入 JSON');
    expect(byText('th', '防御').parentElement?.textContent).toContain('截断前 DEF -400 → 有效 DEF 0');
    expect(byText('th', '抗性').parentElement?.textContent).toContain('截断前抗性 120% → 有效抗性 90%');
    expect(byText('th', '合并免伤').parentElement?.textContent).toContain('已应用 1% 下限');
  });

  it('实测为零时保留误差且不计算相对误差', () => {
    input(field('游戏实测伤害（选填）'), '0');
    expect(byText('dt', '有符号误差').nextElementSibling?.textContent).toBe('+6,480');
    expect(byText('dt', '相对误差').nextElementSibling?.textContent).toBe('不可计算（实测为零）');
    input(field('游戏实测伤害（选填）'), '6400');
    expect(byText('dt', '绝对误差').nextElementSibling?.textContent).toBe('80');
    expect(byText('dt', '相对误差').nextElementSibling?.textContent).toBe('1.25%');
  });

  it('记录往返重算理论结果，并保留未编辑百分数的精度', () => {
    const precise = { ...example, resistance: { base: 0.12345678901234567 } };
    const record = {
      id: 'test-record', gameVersion: '仅用于测试', description: '往返',
      observation: { damage: null, notes: '' }, request: precise, result: { damage: 0 },
    };
    input(jsonField(), JSON.stringify(record));
    click('导入 JSON');
    assertDamageRequest(precise);
    const exported = resultFromExport();
    expect(exported).toEqual({ ...record, result: calculateDamage(precise) });
    const serialized = jsonField().value;
    click('载入 6480 理论示例');
    input(jsonField(), serialized);
    click('导入 JSON');
    expect(resultFromExport()).toEqual(exported);
    input(field('攻击者等级'), '81');
    click('计算伤害');
    expect(resultFromExport()).toMatchObject({ request: { attackerLevel: 81, resistance: precise.resistance } });
  });

  it('拒绝损坏的导入，保留有效结果和表单', () => {
    input(jsonField(), '{"kind":');
    click('导入 JSON');
    expect(document.querySelector('[role="status"]')?.textContent).toContain('JSON 格式无效');
    expect(document.querySelector('#final-damage')?.textContent).toBe('6,480');
    input(field('攻击者等级'), 'Infinity');
    click('计算伤害');
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('请输入有限数值');
  });
});
