import example from '../../examples/basic-damage.json' with { type: 'json' };
import { battleScenarios, createScenarioDefinition } from '../battle/scene.js';
import { assertDamageRequest, calculateDamage } from '../index.js';
import type { DamageRequest, DamageResult } from '../index.js';
import { button, element, labeled, numberField, textField } from './controls.js';
import { createEditor } from './editor.js';
import { emptyObservation, parseImport } from './record.js';
import type { ObservationFields, ValidationRecord } from './record.js';
import { format, renderBreakdown, renderComparison } from './result.js';
import { t } from './messages.js';

export function mountCalculator(host: HTMLElement): void {
  const page = element('main');
  const header = element('header', undefined, 'page-header');
  header.append(element('h1', t('damageTool')), element('p', '输入一次命中的参数，核对各乘区与游戏实测。'));
  const grid = element('div', undefined, 'workspace');
  const inputColumn = element('section', undefined, 'input-column');
  const resultColumn = element('aside', undefined, 'result-column');
  inputColumn.setAttribute('aria-label', '计算输入');
  resultColumn.setAttribute('aria-label', '计算结果与实测');

  const error = element('p', undefined, 'error');
  error.setAttribute('role', 'alert');
  error.hidden = true;
  function showError(message: string) {
    error.textContent = message;
    error.hidden = !message;
  }
  const editor = createEditor(showError);
  const sample = button('载入 6480 理论示例', () => loadExample(), 'subtle');
  inputColumn.append(sample, editor.form);

  const resultPanel = element('section', undefined, 'panel');
  const heading = element('div', undefined, 'result-heading');
  const total = element('output', '—');
  total.id = 'final-damage';
  total.setAttribute('aria-label', '最终理论伤害');
  heading.append(element('h2', '最终理论伤害'), total);
  const breakdown = element('div', undefined, 'breakdown');
  resultPanel.append(breakdown);

  const observation = element('section', undefined, 'panel observation');
  const observed = numberField('游戏实测伤害（选填）');
  const comparison = element('dl', undefined, 'numbers');
  comparison.setAttribute('aria-live', 'polite');
  const observationError = element('p', undefined, 'error');
  observationError.setAttribute('role', 'alert');
  observationError.hidden = true;
  const recordMeta = element('details');
  const id = textField('记录编号');
  const gameVersion = textField('游戏版本');
  const description = textField('描述');
  const notes = element('textarea');
  notes.rows = 3;
  recordMeta.append(
    element('summary', '实测记录信息'), id.element, gameVersion.element, description.element, labeled('实测备注', notes),
  );
  observation.append(element('h2', '实测对比'), observed.element, observationError, comparison, recordMeta);

  let preserved: DamageRequest | undefined;
  let current: { request: DamageRequest; result: DamageResult } | undefined;
  const exchange = element('details', undefined, 'panel exchange');
  const json = element('textarea');
  json.rows = 8;
  json.spellcheck = false;
  const exchangeStatus = element('p', undefined, 'hint');
  exchangeStatus.setAttribute('role', 'status');

  const importButton = button('导入 JSON', () => {
    try {
      const imported = parseImport(json.value);
      const result = calculateDamage(imported.request);
      load(imported, result);
      exchangeStatus.textContent = '已导入并重新计算';
    } catch (importError) {
      exchangeStatus.textContent = errorText(importError);
    }
  }, 'subtle');
  const exportButton = button('生成记录 JSON', () => {
    if (!current) return;
    try {
      const record: ValidationRecord = {
        id: id.input.value, gameVersion: gameVersion.input.value || null,
        description: description.input.value, observation: { damage: readObservation(), notes: notes.value },
        request: current.request, result: current.result,
      };
      json.value = JSON.stringify(record, null, 2);
      json.focus();
      json.select();
      exchangeStatus.textContent = '已生成并选中 JSON，可复制保存';
    } catch (exportError) {
      exchangeStatus.textContent = errorText(exportError);
    }
  }, 'subtle');
  const exchangeActions = element('div', undefined, 'exchange-actions');
  exchangeActions.append(importButton, exportButton);
  exchange.append(element('summary', 'JSON 导入与导出'), labeled('计算请求或实测记录 JSON', json), exchangeActions, exchangeStatus);
  resultColumn.append(resultPanel, observation, exchange);

  function errorText(failure: unknown): string {
    return failure instanceof Error ? failure.message : String(failure);
  }

  function readObservation(): number | null {
    const damage = observed.readOptional() ?? null;
    if (damage !== null && damage < 0) throw new Error('游戏实测伤害：请输入非负数值');
    return damage;
  }

  function updateComparison() {
    observationError.hidden = true;
    comparison.replaceChildren();
    try {
      const damage = readObservation();
      if (current && damage !== null) renderComparison(comparison, current.result.damage, damage);
    } catch (observationFailure) {
      observationError.textContent = errorText(observationFailure);
      observationError.hidden = false;
    }
  }

  function showResult(request: DamageRequest, result: DamageResult) {
    current = { request, result };
    total.textContent = format(result.damage);
    renderBreakdown(breakdown, result);
    exportButton.disabled = false;
    updateComparison();
  }

  function load(record: ObservationFields & { request: DamageRequest }, result: DamageResult) {
    editor.load(record.request);
    preserved = record.request;
    id.input.value = record.id;
    gameVersion.input.value = record.gameVersion ?? '';
    description.input.value = record.description;
    notes.value = record.observation.notes;
    observed.set(record.observation.damage ?? undefined);
    showError('');
    showResult(record.request, result);
  }

  function loadExample() {
    assertDamageRequest(example);
    load({ ...emptyObservation(), request: example }, calculateDamage(example));
    exchangeStatus.textContent = '';
    json.value = '';
  }

  editor.form.addEventListener('input', event => {
    if (event.target instanceof HTMLInputElement && event.target.closest('.defense-helper')) return;
    preserved = undefined;
    current = undefined;
    total.textContent = '—';
    breakdown.replaceChildren(element('p', '输入已修改，计算后更新明细。', 'hint'));
    exportButton.disabled = true;
    exchangeStatus.textContent = '';
    showError('');
    updateComparison();
  });
  editor.form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const request = preserved ?? editor.read();
      showResult(request, calculateDamage(request));
      showError('');
    } catch (calculationError) {
      showError(errorText(calculationError));
      error.scrollIntoView?.({ block: 'nearest' });
    }
  });
  observed.element.addEventListener('input', updateComparison);

  page.append(header, error, grid);
  grid.append(heading, inputColumn, resultColumn);
  host.replaceChildren(page);
  loadExample();
}

const app = document.querySelector<HTMLElement>('#app');
if (app) mountViews(app);

function mountViews(host: HTMLElement): void {
  const nav = element('nav', undefined, 'app-views');
  nav.setAttribute('aria-label', t('tools'));
  const calculatorLink = element('a', t('damageTool'));
  calculatorLink.href = '#damage';
  const battleLink = element('a', t('battle'));
  battleLink.href = '#battle';
  nav.append(calculatorLink, battleLink);
  const calculator = element('div');
  const inspector = element('div');
  let loading = false;
  let loaded = false;
  host.replaceChildren(nav, calculator, inspector);
  mountCalculator(calculator);

  function showView(): void {
    const isBattle = location.hash !== '#damage';
    nav.hidden = isBattle;
    document.title = t(isBattle ? 'battle' : 'damageTool') + ' · HSR Battle Simulator';
    calculator.hidden = isBattle;
    inspector.hidden = !isBattle;
    calculatorLink.setAttribute('aria-current', isBattle ? 'false' : 'page');
    battleLink.setAttribute('aria-current', isBattle ? 'page' : 'false');
    if (isBattle && !loading && !loaded) {
      loading = true;
      void import('./battle.js').then(({ mountBattleInspector }) => {
        mountBattleInspector(inspector, { scenarios: battleScenarios, createDefinition: createScenarioDefinition });
        loaded = true;
      }).catch((error: unknown) => {
        const message = element('p', error instanceof Error ? error.message : String(error), 'error');
        message.setAttribute('role', 'alert');
        inspector.replaceChildren(message);
      }).finally(() => { loading = false; });
    }
  }
  window.addEventListener('hashchange', showView);
  showView();
}
