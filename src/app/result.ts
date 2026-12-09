import type { DamageResult } from '../index.js';
import { element } from './controls.js';

const formatter = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 8 });

export function format(value: number): string {
  if (!Number.isFinite(value)) return '超出数值范围';
  if (Math.abs(value) >= 1e12 || (value !== 0 && Math.abs(value) < 1e-8)) return value.toExponential(6);
  return formatter.format(value);
}

function line(label: string, text: string): HTMLDivElement {
  const row = element('div');
  row.append(element('dt', label), element('dd', text));
  return row;
}

function multiplierRow(label: string, multiplier: number, explanation: string): HTMLTableRowElement {
  const row = element('tr');
  const heading = element('th', label);
  heading.scope = 'row';
  row.append(heading, element('td', format(multiplier)), element('td', explanation));
  return row;
}

function terms(terms: readonly { value: number; name?: string }[], empty = ''): string {
  const descriptions = terms.map(term => term.name ? `${term.name} ${format(term.value)}` : format(term.value));
  return descriptions.join('、') || empty;
}

export function renderBreakdown(container: HTMLElement, result: DamageResult): void {
  const base = element('dl', undefined, 'numbers');
  if (result.base.mode === 'evaluated') {
    base.append(line(result.base.name || '已求值表达式', format(result.base.damage)));
  } else {
    for (const component of result.base.components) {
      const multipliers = [format(component.baseMultiplier), ...(component.multiplierBonuses ?? []).map(term => format(term.value))];
      const multiplier = multipliers.length === 1 ? multipliers[0] : `(${multipliers.join(' + ')})`;
      base.append(line(component.name || '有效属性参照',
        `${format(component.referenceValue)} × ${multiplier} = ${format(component.damage)}`));
    }
    if (result.base.flat.length > 0) {
      base.append(line('固定加算', `${terms(result.base.flat)} · 合计 ${format(result.base.flatTotal)}`));
    }
  }
  base.append(line('最终基础伤害', format(result.base.damage)));

  const table = element('table');
  table.setAttribute('aria-label', '乘区明细');
  const headers = element('tr');
  for (const title of ['乘区', '系数', '计算明细']) {
    const cell = element('th', title);
    cell.scope = 'col';
    headers.append(cell);
  }
  const head = element('thead');
  head.append(headers);
  const body = element('tbody');
  const { original, critical, boost, weaken, defense, resistance, vulnerability, mitigation } = result;
  const critProbability = critical.probability === null ? '' : `，判定概率 ${format(critical.probability * 100)}%`;
  body.append(
    multiplierRow('原伤害', original.multiplier, terms(original.terms, '无修正')),
    multiplierRow('实际暴击区', critical.multiplier,
      `选用${critical.selected === 'dot' ? '持续伤害暴击区' : '普通暴击区'} · 普通 ${format(critical.ordinaryMultiplier)} · DoT ${format(critical.dotMultiplier)}${critProbability}`),
    multiplierRow('增伤', boost.multiplier, `加算 ${format(boost.sum)}`),
    multiplierRow('虚弱', weaken.multiplier, `有效虚弱 ${format(weaken.effective * 100)}%`),
    multiplierRow('防御', defense.multiplier, `截断前 DEF ${format(defense.raw)} → 有效 DEF ${format(defense.effective)}`),
    multiplierRow('抗性', resistance.multiplier, `截断前抗性 ${format(resistance.raw * 100)}% → 有效抗性 ${format(resistance.effective * 100)}%`),
    multiplierRow('易伤', vulnerability.multiplier, `加算 ${format(vulnerability.sum)}`),
    multiplierRow('普通免伤', mitigation.reductionMultiplier, terms(mitigation.terms, '无修正')),
    multiplierRow('韧性', mitigation.toughnessMultiplier,
      { unbroken: '具有韧性免伤 · 未击破', broken: '已击破', none: '无韧性免伤' }[mitigation.toughness]),
    multiplierRow('合并免伤', mitigation.multiplier,
      `合并原始系数 ${format(mitigation.raw)} → ${format(mitigation.multiplier)} · ${mitigation.floorApplied ? '已应用 1% 下限' : '未触发 1% 下限'}`),
  );
  table.append(head, body);
  const raw = element('details');
  raw.append(element('summary', '原始计算结果（JSON）'), element('pre', JSON.stringify(result, null, 2)));
  container.replaceChildren(element('h3', '基础伤害'), base, table, raw);
}

export function renderComparison(container: HTMLElement, theory: number, observed: number): void {
  const signed = theory - observed;
  const absolute = Math.abs(signed);
  const relative = observed === 0 ? '不可计算（实测为零）' : format((absolute / observed) * 100);
  const relativeText = observed === 0 || relative === '超出数值范围' ? relative : `${relative}%`;
  container.replaceChildren(
    line('理论伤害', format(theory)),
    line('游戏实测伤害', format(observed)),
    line('有符号误差', `${signed > 0 ? '+' : ''}${format(signed)}`),
    line('绝对误差', format(absolute)),
    line('相对误差', relativeText),
  );
}
