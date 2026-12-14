import { isFormationOccupant } from '../battle/formation.js';
import { createWaveOneDefinition } from '../battle/scene.js';
import { BattleRuntime } from '../battle/runtime.js';
import { damageEstimates, formatEstimate, formatBattleNumber as format, formatBattlePercent as percent, formatBattleToughness as toughness, summarizeAttackDamage } from '../battle/presentation.js';
import type { InspectionEffect } from '../battle/inspection.js';
import type { BattleReplay } from '../battle/runtime.js';
import type { ActionHistoryRow, ActionKind, BattleCheckpoint, BattleDamageTrace, BattleDefinition, BattleSnapshot, Element as DamageElement, EntityState, Mode, TraceEntry } from '../battle/types.js';
import type { StatBreakdown } from '../stat/types.js';
import { button, element, labeled, selectField } from './controls.js';

const states: Record<BattleSnapshot['status'], string> = {
  running: '可推进', waiting: '等待输入', waveCleared: '当前波已清除', defeat: '我方战败', blocked: '结算中止',
  victory: '战斗胜利', scenarioCompleted: '已到达场景验收终点',
};
const statNames: Readonly<Record<string, string>> = {
  hp: '生命上限', atk: '攻击力', def: '防御力', spd: '速度',
  crit_rate: '暴击率', crit_dmg: '暴击伤害', break_dmg: '击破特攻', break_efficiency: '弱点击破效率',
  break_boost: '击破增伤', super_break_boost: '超击破增伤', elation_dmg: '欢愉度', merrymake: '增笑',
  effect_hit: '效果命中', effect_res: '效果抵抗', sp_rate: '能量恢复效率',
  heal_rate: '治疗量加成', heal_taken: '受治疗量', all_dmg: '全属性增伤',
  physical_dmg: '物理增伤', fire_dmg: '火增伤', ice_dmg: '冰增伤', thunder_dmg: '雷增伤',
  wind_dmg: '风增伤', quantum_dmg: '量子增伤', imaginary_dmg: '虚数增伤',
};
const statusNames: Readonly<Record<string, string>> = {
  attack: '攻击', damage: '伤害', event: '事件', request: '插入请求', commit: '状态变更',
  window: '输入窗口', windowSuspended: '挂起输入', choice: '选择', diagnostic: '阻塞',
};
const requestStages: Readonly<Record<string, string>> = {
  waiting: '等待', queued: '排队', preparing: '准备', targeting: '选择目标', executing: '执行中',
};
const executionPhases: Readonly<Record<string, string>> = {
  naturalSkill: '等待选技', insertSkill: '等待选技', ordinaryTarget: '等待目标', chainTarget: '等待续选',
  ultimateTarget: '等待目标', observation: '等待观测', postAction: '等待继续', completed: '已完成',
  attack: '攻击结算中', executing: '结算中',
};
const metricNames: Readonly<Record<Metric, string>> = {
  cut: '理论伤害', hp: '当前 HP', energy: '能量', toughness: '韧性', points: '战技点', av: '累计 AV',
};
type Metric = 'cut' | 'hp' | 'energy' | 'toughness' | 'points' | 'av';
const actionNames: Record<ActionKind, string> = {
  natural: '常规回合', ultimate: '终结技', extra: '额外回合', extraAction: '同回合后续',
  followUp: '追击', recast: '再现', ability: '被动触发', system: '系统',
};
const avFormat = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatAV = (value: number) => avFormat.format(value);
const flatStats = new Set(['hp', 'atk', 'def', 'spd']);
const elementalStats = new Set(['physical_dmg', 'fire_dmg', 'ice_dmg', 'thunder_dmg', 'wind_dmg', 'quantum_dmg', 'imaginary_dmg']);
const elementNames: Record<DamageElement, string> = {
  physical: '物理', fire: '火', ice: '冰', thunder: '雷', wind: '风', quantum: '量子', imaginary: '虚数',
};
const effectNames: Record<InspectionEffect['kind'], string> = { buff: '增益', debuff: '负面效果', other: '其他效果' };
const checkpointNames: Record<BattleCheckpoint['boundary'], string> = {
  opening: '进战后', turnEnd: '自然回合结束', cycle: '轮次变化', action: '行动完成', terminal: '战斗结算',
  input: '输入窗口', wave: '波次变化', phase: '敌方阶段变化',
};

function formatStat(stat: string, value: number | undefined): string {
  if (value === undefined) return '—';
  return flatStats.has(stat) ? format(value) : percent(value);
}

function waveLabel({ wave, phase }: BattleSnapshot): string {
  return `第 ${wave ?? 1} 波${phase === undefined ? '' : ` · 第 ${phase} 阶段`}`;
}

interface Observation {
  readonly revision: number;
  readonly checkpoint?: string;
  readonly entity?: string;
  readonly sequence: number;
  readonly metric: Metric;
  readonly subject: string;
  readonly observed: number;
  readonly simulated: number;
  readonly tolerance: number;
}

function table(headers: readonly string[], records: readonly (readonly (string | HTMLElement)[])[]): HTMLTableElement {
  const result = element('table');
  const head = result.createTHead().insertRow();
  head.append(...headers.map((name) => {
    const field = element('th', name);
    field.scope = 'col';
    return field;
  }));
  const body = result.createTBody();
  for (const record of records) {
    const row = body.insertRow();
    for (const value of record) row.insertCell().append(value);
  }
  return result;
}

function panel(label: string, className = ''): HTMLElement {
  const result = element('section', undefined, `battle-panel ${className}`);
  result.append(element('h2', label));
  return result;
}

const fractionFields = new Set([
  'probability', 'roll', 'critRate', 'critDamage', 'bonus', 'baseMultiplier', 'multiplierBonusTotal',
  'multiplier', 'ordinaryMultiplier', 'dotMultiplier', 'toughnessMultiplier', 'reductionMultiplier', 'percentFactor',
]);
const exactDamageFields = new Set([
  'levelBase', 'baseDamage', 'damage', 'elementMultiplier', 'maxToughnessMultiplier', 'breakEffect', 'breakEffectMultiplier',
]);

function details(
  label: string, value: unknown, isPercent?: (key: string, holder: object) => boolean,
): HTMLDetailsElement {
  const result = element('details');
  result.append(element('summary', label), element('pre', JSON.stringify(value, function(this: object, key, item: unknown) {
    if (typeof item !== 'number' || exactDamageFields.has(key)) return item;
    return fractionFields.has(key) || isPercent?.(key, this) ? percent(item) : format(item);
  }, 2)));
  return result;
}

function statPercentages(stats: readonly StatBreakdown[]): (key: string, holder: object) => boolean {
  const percentValues = new Set<object>();
  const percentAmounts = new Set<object>();
  for (const stat of stats) {
    const relative = !flatStats.has(stat.ref.stat);
    if (relative) {
      percentValues.add(stat);
      percentAmounts.add(stat.seed);
    }
    for (const source of stat.seed.sources ?? []) if (relative || source.bucket === 'ratio') percentValues.add(source);
    for (const contribution of stat.contributions) {
      if (relative) percentAmounts.add(contribution);
      if (relative || contribution.kind === 'resolved' && contribution.operation === 'whiteRatio') percentValues.add(contribution);
      const reads = contribution.kind === 'live' ? contribution.reads : contribution.snapshot?.reads ?? [];
      for (const read of reads) if (!flatStats.has(read.stat)) percentValues.add(read);
    }
  }
  return (key, holder) => key === 'value' ? percentValues.has(holder)
    : ['amount', 'effective', 'convertible', 'converted'].includes(key) && percentAmounts.has(holder);
}

function hpBar(entity: EntityState): HTMLProgressElement {
  const progress = element('progress');
  progress.max = entity.maxHp || 1;
  progress.value = entity.hp;
  progress.setAttribute('aria-label', `${entity.definition.name} 的生命值`);
  return progress;
}

function targetLabel(entity: EntityState, entities: readonly EntityState[]): string {
  const { definition } = entity;
  const identify = definition.summoner || entities.some(({ definition: other }) =>
    other.id !== definition.id && other.name === definition.name);
  return definition.name + (identify ? ` · ${definition.id}` : '');
}

function statSources(stat: StatBreakdown): HTMLDetailsElement {
  const result = element('details');
  const source = stat.seed.sources ?? [];
  const contributions = stat.contributions;
  result.append(element('summary', `${source.length + contributions.length} 项`), element('ul'));
  const list = result.lastElementChild;
  list?.append(...source.map((item) => element('li',
    `${item.source} · ${item.sourceId}${item.propertyType ? ` · ${item.propertyType}` : ''} · ${item.bucket === 'ratio' ? percent(item.value) : formatStat(stat.ref.stat, item.value)}`,
  )));
  list?.append(...contributions.map((item) => element('li',
    `${item.source.effectId} · ${item.source.instanceId} · ${item.layer} · ${formatStat(stat.ref.stat, item.amount)}`,
  )));
  if (contributions.length > 0) result.append(details('贡献取值明细', contributions, statPercentages([stat])));
  return result;
}

function damageDetail(event: TraceEntry, entities: readonly EntityState[]): HTMLElement {
  const result = element('div', undefined, 'battle-trace-detail');
  result.append(element('h3', `#${event.sequence} · ${event.label}`),
    element('p', `版本 ${event.revision} · AV ${format(event.av)} · 因果 ${event.cause}`, 'battle-muted'));
  if (event.kind !== 'damage') {
    if (event.detail !== undefined) result.append(details('事件明细', event.detail));
    return result;
  }
  const damage = event.detail as BattleDamageTrace;
  const { defense, resistance, vulnerability, mitigation } = damage.result;
  const terms = new Set<object>([...vulnerability.terms, ...mitigation.terms]);
  if (damage.kind === 'regular') {
    const { base, boost, original } = damage.result;
    for (const term of [...original.terms, ...boost.terms,
      ...(base.mode === 'components' ? base.components.flatMap((entry) => entry.multiplierBonuses ?? []) : [])]) terms.add(term);
  } else if (damage.kind === 'break') {
    for (const term of damage.result.breakBoost.terms) terms.add(term);
  }
  const name = (id: string) => entities.find((entity) => entity.definition.id === id)?.definition.name ?? id;
  const description = damage.kind === 'super-break' ? '超击破 · ' + name(damage.provider) + ' · ' + damage.conversion +
    ' · ' + percent(damage.result.conversionMultiplier) + ' · 削韧 ' + toughness(damage.result.eligibleToughnessReduction)
    : damage.kind === 'elation' ? '欢愉伤害 · 第 ' + damage.hit + ' 段' : damage.kind === 'regular'
    ? (damage.trueDamage ? '真实伤害 · ' : damage.result.kind === 'dot' ? '持续伤害 · ' :
      damage.result.kind === 'additional' ? '附加伤害 · ' : '') + '第 ' + damage.hit + ' 段'
    : (damage.modifier ? '延迟击破' : '普通击破') + ' · 来源命中 ' + damage.origin.cause + (damage.modifier ? ' · 状态 ' + damage.modifier : '');
  result.append(element('p', `${name(damage.actor)} → ${name(damage.target)} · ${description} · ${damage.id}`),
    table(['理论伤害', 'HP 变化', '韧性变化'], [[
      format(damage.result.damage), `${format(damage.hpBefore)} → ${format(damage.hpAfter)}`,
      `${toughness(damage.toughnessBefore)} → ${toughness(damage.toughnessAfter)}`,
    ]]),
    details('伤害乘区', damage.result, (key, holder) => holder === resistance || damage.kind === 'regular' && holder === damage.result.weaken ||
      holder === defense && ['boost', 'reduction', 'ignore'].includes(key) ||
      holder === mitigation && key === 'raw' || holder === vulnerability && key === 'sum' ||
      key === 'value' && terms.has(holder)),
    details('属性读取与贡献', damage.reads, statPercentages(damage.reads)));
  if (damage.kind === 'super-break') result.append(details('转化账本（原始单位）', {
    attack: damage.attack, scope: damage.scope, coefficient: damage.coefficient, records: damage.records,
  }));
  if (damage.kind === 'regular' && damage.estimate) result.prepend(element('p', formatEstimate(damage.estimate)));
  if (damage.kind === 'regular' && damage.toughness.base > 0) {
    const raw = damage.toughness;
    result.append(table(['基础削韧', '潜在削韧', '实际削韧'], [[toughness(raw.base), toughness(raw.potential), toughness(raw.applied + raw.extraApplied)]]), details('削韧明细（原始单位）', raw));
  }
  return result;
}

function readExchange(text: string): { replay: BattleReplay; observations: Observation[] } {
  const input: unknown = JSON.parse(text);
  if (typeof input !== 'object' || !input || Array.isArray(input)) throw new Error('请选择一个回放 JSON 对象');
  if (!('battle' in input)) return { replay: input as BattleReplay, observations: [] };
  if (!input.battle || typeof input.battle !== 'object' || !('observations' in input) || !Array.isArray(input.observations))
    throw new Error('回放或观察记录缺失');
  const observations = input.observations.map((record: unknown) => {
    if (!record || typeof record !== 'object' || !('revision' in record) || !('sequence' in record) ||
      !('metric' in record) || !('subject' in record) || !('observed' in record) || !('simulated' in record) ||
      !('tolerance' in record) || typeof record.tolerance !== 'number' || !Number.isFinite(record.tolerance) || record.tolerance < 0 ||
      ('checkpoint' in record && typeof record.checkpoint !== 'string') ||
      ('entity' in record && typeof record.entity !== 'string') ||
      typeof record.metric !== 'string' || !Object.hasOwn(metricNames, record.metric) ||
      typeof record.revision !== 'number' || !Number.isSafeInteger(record.revision) || record.revision < 0 ||
      typeof record.sequence !== 'number' || !Number.isSafeInteger(record.sequence) || record.sequence < 0 ||
      typeof record.subject !== 'string' || !Number.isFinite(record.observed) || !Number.isFinite(record.simulated))
      throw new Error('游戏观察记录有无效字段');
    return record as Observation;
  });
  return { replay: input.battle as BattleReplay, observations };
}

export interface BattleInspectorScenarios {
  readonly scenarios: readonly { readonly id: string; readonly replayId?: string; readonly label: string; readonly location?: string }[];
  readonly createDefinition: (scenarioId: string) => BattleDefinition;
  readonly initialScenario?: string;
}

export function mountBattleInspector(host: HTMLElement, source: BattleDefinition | BattleInspectorScenarios = createWaveOneDefinition()): void {
  const scenarios = 'createDefinition' in source ? source : undefined;
  let definition = 'createDefinition' in source
    ? source.createDefinition(source.initialScenario ?? source.scenarios[0]!.id) : source;
  const scenarioKey = (id: string) => scenarios?.scenarios.find(row => (row.replayId ?? row.id) === id)?.id ?? id;
  const page = element('main', undefined, 'battle-page');
  const summary = element('header', undefined, 'battle-summary');
  const progress = element('dl', undefined, 'battle-progress');
  const location = element('p', undefined, 'battle-location');
  const alert = element('p', undefined, 'error');
  alert.setAttribute('role', 'alert');
  alert.hidden = true;
  summary.append(location, element('h1', '战斗检查器'), progress);

  const overview = panel('战斗单位', 'battle-overview');
  const units = element('div', undefined, 'battle-units');
  overview.append(units);
  const control = panel('执行', 'battle-control');
  const actions = element('div', undefined, 'battle-actions');
  const input = element('section', undefined, 'battle-input');
  input.setAttribute('aria-live', 'polite');
  const mode = selectField<Mode>('决策模式', [['seeded', '固定种子'], ['observed', '游戏观察']]);
  const seed = element('input');
  seed.type = 'number';
  seed.min = '0';
  seed.max = '4294967295';
  seed.value = '1';
  const configuration = element('div', undefined, 'battle-config');
  const scenario = scenarios ? selectField('场景', scenarios.scenarios.map(({ id, label }) => [id, label])) : undefined;
  scenario?.input.addEventListener('change', () => act(() => {
    try {
      const nextDefinition = scenarios!.createDefinition(scenario.read());
      const replacement = new BattleRuntime(nextDefinition, { mode: mode.read(), seed: seed.valueAsNumber });
      definition = nextDefinition;
      battle = replacement;
      resetSelection();
      observations = [];
    } finally {
      scenario.set(scenarioKey(definition.id));
    }
  }));
  const next = button('下一个检查点', () => act(() => { battle.step(); }), 'subtle');
  const advance = button('推进到输入', () => act(() => { battle.advance(); }), 'primary');
  const restart = button('重新开战', () => act(() => {
    const value = seed.valueAsNumber;
    battle = new BattleRuntime(definition, { mode: mode.read(), seed: value });
    resetSelection();
    observations = [];
  }), 'subtle');
  if (scenario) configuration.append(scenario.element);
  configuration.append(mode.element, labeled('种子', seed), restart);
  actions.append(advance, next);
  control.append(configuration, actions, input);

  const stats = panel('单位明细', 'battle-inspect');
  const targetPicker = element('select');
  targetPicker.addEventListener('change', () => { selectedId = targetPicker.value; render(); });
  const info = element('div');
  stats.append(labeled('检查目标', targetPicker), info);

  const timeline = panel('行动序列', 'battle-timeline');
  const order = element('div', undefined, 'battle-order');
  const requests = element('div', undefined, 'battle-requests');
  timeline.append(order, requests);

  const attackDamage = panel('攻击伤害', 'battle-attack-damage');
  const attackPicker = element('select');
  const attackBody = element('div');
  attackPicker.addEventListener('change', () => {
    selectedAttack = attackPicker.value;
    render();
  });
  attackDamage.append(labeled('攻击', attackPicker), attackBody);

  const records = element('details', undefined, 'battle-panel battle-records');
  records.append(element('summary', '原始结算轨迹'));
  const traceFilter = selectField<'damage' | 'all'>('轨迹筛选', [['damage', '伤害'], ['all', '全部节点']]);
  const tracePicker = element('select');
  const eventBody = element('div');
  traceFilter.set('all');
  traceFilter.input.addEventListener('change', () => { followingTrace = true; render(); });
  tracePicker.addEventListener('change', () => {
    followingTrace = false;
    selectedSequence = Number(tracePicker.value);
    render();
  });
  const traceControls = element('div', undefined, 'battle-config');
  traceControls.append(traceFilter.element, labeled('检查点', tracePicker),
    button('最新节点', () => { followingTrace = true; render(); }, 'subtle'));
  records.append(traceControls, eventBody);
  const evidence = element('details', undefined, 'battle-panel battle-evidence');
  evidence.append(element('summary', '实机观测与差异'));
  const anchor = element('p', undefined, 'battle-muted');
  const metric = selectField<Metric>('对比项目', [
    ['hp', '选中单位 HP'], ['energy', '选中单位能量'], ['toughness', '选中单位韧性'],
    ['points', '队伍战技点'], ['av', '累计 AV'], ['cut', '选中伤害的理论值'],
  ]);
  const observed = element('input');
  observed.type = 'number';
  observed.min = '0';
  observed.step = 'any';
  const tolerance = element('input');
  tolerance.type = 'number';
  tolerance.min = '0';
  tolerance.step = 'any';
  tolerance.value = '0';
  const evidenceResults = element('div');
  const observationFields = element('div', undefined, 'battle-config');
  observationFields.append(metric.element, labeled('游戏读数', observed), labeled('显示容差', tolerance),
    button('登记读数', () => act(recordObservation), 'subtle'));
  evidence.append(anchor, observationFields, evidenceResults);
  const exchange = element('details', undefined, 'battle-panel battle-exchange');
  const json = element('textarea');
  json.rows = 6;
  json.spellcheck = false;
  const exchangeActions = element('div', undefined, 'battle-actions');
  const exchangeStatus = element('p', undefined, 'battle-muted');
  exchangeStatus.setAttribute('role', 'status');
  exchangeActions.append(button('生成回放', () => act(() => {
    json.value = JSON.stringify({ battle: battle.exportReplay(), observations }, null, 2);
    json.select();
    exchangeStatus.textContent = '已生成回放与独立观察记录';
  }), 'subtle'), button('读取回放', () => act(() => {
    const transfer = readExchange(json.value);
    const replayDefinition = scenarios && transfer.replay.scenario !== definition.id
      ? scenarios.createDefinition(scenarioKey(transfer.replay.scenario)) : definition;
    battle = BattleRuntime.replay(replayDefinition, transfer.replay);
    definition = replayDefinition;
    mode.set(transfer.replay.mode);
    seed.value = String(transfer.replay.seed);
    observations = transfer.observations;
    resetSelection();
    exchangeStatus.textContent = '已还原回放检查点';
  }), 'subtle'));
  exchange.append(element('summary', '回放导入与导出'), labeled('回放 JSON', json), exchangeActions, exchangeStatus);

  const filters = element('div', undefined, 'battle-panel battle-filters');
  const actorFilter = element('select');
  const randomOnly = element('input');
  randomOnly.type = 'checkbox';
  const kindFilters = new Map<ActionKind, HTMLInputElement>();
  const types = element('div', undefined, 'battle-types');
  for (const [kind, label] of Object.entries(actionNames) as [ActionKind, string][]) {
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    checkbox.addEventListener('change', render);
    kindFilters.set(kind, checkbox);
    const filter = element('label');
    filter.append(checkbox, badge(kind, label));
    types.append(filter);
  }
  actorFilter.addEventListener('change', render);
  randomOnly.addEventListener('change', render);
  const checkpointPicker = element('select');
  checkpointPicker.addEventListener('change', () => {
    selectedCheckpoint = checkpointPicker.value || undefined;
    selectedAction = selectedCheckpoint ? battle.checkpoint(selectedCheckpoint)?.action : undefined;
    refreshSelection();
  });
  filters.append(labeled('行动单位', actorFilter), labeled('仅看含随机节点', randomOnly), types,
    labeled('历史检查点', checkpointPicker),
    button('定位最新行动', () => {
      selectedCheckpoint = undefined;
      selectedAction = battle.actionHistory().at(-1)?.id;
      refreshSelection();
      historyBody.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }, 'subtle'),
    button('实时状态', () => { selectedAction = selectedCheckpoint = undefined; refreshSelection(); }, 'subtle'));

  const historyPane = element('section', undefined, 'battle-panel battle-history');
  historyPane.setAttribute('aria-label', '行动历史');
  const historyBody = element('div', undefined, 'battle-history-table');
  historyPane.append(historyBody);
  const detailPane = element('section', undefined, 'battle-panel battle-detail');
  detailPane.setAttribute('aria-label', '行动详情');
  const detailHeading = element('header', undefined, 'battle-detail-heading');
  const actionDamage = panel('本步伤害与目标', 'battle-action-damage');
  const randomResults = panel('玩家选择与随机结果', 'battle-random');
  detailPane.append(detailHeading, actionDamage, attackDamage, randomResults, timeline, overview, stats, evidence, records);
  const grid = element('div', undefined, 'battle-grid');
  grid.append(historyPane, detailPane);
  page.append(summary, alert, control, filters, grid, exchange);
  host.replaceChildren(page);

  let battle = new BattleRuntime(definition);
  let selectedId: string | undefined;
  let selectedSequence: number | undefined;
  let selectedAction: string | undefined;
  let selectedCheckpoint: string | undefined;
  let selectedAttack = '';
  let followingTrace = true;
  let observations: Observation[] = [];

  function act(operation: () => void): void {
    try {
      operation();
      alert.hidden = true;
    } catch (error) {
      alert.textContent = error instanceof Error ? error.message : String(error);
      alert.hidden = false;
    }
    render();
  }

  function badge(kind: ActionKind, label = actionNames[kind]): HTMLElement {
    return element('span', label, `battle-badge ${kind}`);
  }

  function refreshSelection(): void {
    selectedSequence = undefined;
    selectedAttack = '';
    followingTrace = true;
    render();
    detailPane.scrollTop = 0;
  }

  function resetSelection(): void {
    selectedId = undefined;
    selectedSequence = undefined;
    selectedAction = undefined;
    selectedCheckpoint = undefined;
    selectedAttack = '';
    followingTrace = true;
    exchangeStatus.textContent = '';
  }

  function historyCheckpoint(row: ActionHistoryRow | undefined): BattleCheckpoint | undefined {
    const id = selectedCheckpoint ?? row?.checkpoint;
    return id ? battle.checkpoint(id) : undefined;
  }

  function recordObservation(): void {
    const row = battle.actionHistory().find(({ id }) => id === selectedAction);
    const checkpoint = historyCheckpoint(row);
    if (row && !checkpoint) throw new Error('此行动尚未生成历史检查点');
    const snapshot = checkpoint?.snapshot ?? battle.snapshot();
    const history = battle.history();
    const entity = snapshot.entities.find(({ definition }) => definition.id === selectedId);
    const key = metric.read();
    let event = checkpoint ? history.find(({ sequence }) => sequence === checkpoint.trace) : history.at(-1);
    let value: number | undefined;
    let subject = '战斗';
    let observedEntity: string | undefined;
    if (key === 'cut') {
      event = history.find((entry) => entry.sequence === selectedSequence);
      if (event?.kind === 'damage') {
        value = (event.detail as BattleDamageTrace).result.damage;
        subject = event.label;
      }
    } else if (key === 'points' || key === 'av') value = snapshot[key];
    else if (entity) {
      value = key === 'toughness' ? entity.toughness / 3 : entity[key];
      const { id, name } = entity.definition;
      observedEntity = id;
      subject = snapshot.entities.filter(({ definition }) => definition.name === name).length > 1 ? `${name} · ${id}` : name;
    }
    if (value === undefined || !Number.isFinite(observed.valueAsNumber) || observed.valueAsNumber < 0)
      throw new Error('请选择可核对的单位或伤害节点，并填写非负游戏读数');
    if (!Number.isFinite(tolerance.valueAsNumber) || tolerance.valueAsNumber < 0)
      throw new Error('显示容差必须是非负数');
    const revision = key === 'cut' && event ? event.revision : snapshot.revision;
    const sequence = event?.sequence ?? 0;
    observations = observations.filter((record) => record.sequence !== sequence || record.revision !== revision ||
      record.checkpoint !== checkpoint?.id || record.entity !== observedEntity || record.metric !== key || record.subject !== subject);
    observations.push({
      revision, sequence, ...(checkpoint ? { checkpoint: checkpoint.id } : {}),
      ...(observedEntity ? { entity: observedEntity } : {}), metric: key, subject, observed: observed.valueAsNumber,
      simulated: value, tolerance: tolerance.valueAsNumber,
    });
    observed.value = '';
  }

  function renderUnits(snapshot: BattleSnapshot, occupants: readonly EntityState[]): void {
    units.replaceChildren(...(['ally', 'enemy'] as const).map((team) => {
      const group = element('section', undefined, `battle-unit-group ${team}`);
      const cards = occupants.filter((entity) => entity.definition.team === team).map((entity) => {
        const { id, energyMax } = entity.definition;
        const card = button('', () => { selectedId = id; render(); }, 'battle-unit');
        card.setAttribute('aria-pressed', String(id === selectedId));
        if (id === snapshot.active) card.setAttribute('data-active', '');
        const numberCells = [`HP ${format(entity.hp)} / ${format(entity.maxHp)}`];
        if (energyMax !== undefined && energyMax > 0) numberCells.push(`能量 ${format(entity.energy)} / ${format(energyMax)}`);
        if ((entity.definition.toughness ?? 0) > 0)
          numberCells.push(`韧性 ${toughness(entity.toughness)} / ${toughness(entity.definition.toughness ?? 0)}`);
        const title = element('strong', entity.definition.name);
        card.setAttribute('aria-label', targetLabel(entity, snapshot.entities));
        card.append(title, hpBar(entity), element('span', numberCells.join(' · ')));
        return card;
      });
      group.append(element('h3', team === 'ally' ? '我方' : '敌方'), ...cards);
      return group;
    }));
  }

  function renderStats(snapshot: BattleSnapshot, checkpoint?: string): void {
    targetPicker.replaceChildren(...snapshot.entities.map((entity) => {
      const suffix = entity.departed ? ' · 已离场' : entity.hp <= 0 ? ' · 已战败' : '';
      const option = element('option', targetLabel(entity, snapshot.entities) + suffix);
      option.value = entity.definition.id;
      return option;
    }));
    targetPicker.disabled = selectedId === undefined;
    targetPicker.value = selectedId ?? '';
    if (selectedId === undefined) {
      info.replaceChildren(element('p', '选择单位查看属性与效果。'));
      return;
    }
    const { entity, attributes, effects, resources } = battle.inspectEntity(selectedId, checkpoint);
    const { definition, counters } = entity;
    const unitName = (id: string) => {
      const match = snapshot.entities.find((unit) => unit.definition.id === id);
      return match ? targetLabel(match, snapshot.entities) : id;
    };
    const title = element('h3', `${targetLabel(entity, snapshot.entities)} · Lv.${definition.level}`);
    const readings = element('div', undefined, 'battle-target-readings');
    readings.append(element('p', `生命值 ${format(entity.hp)} / ${format(entity.maxHp)}`));
    if (definition.toughness) {
      readings.append(element('p', `韧性 ${toughness(entity.toughness)} / ${toughness(definition.toughness)}`),
        element('p', (entity.weaknessBroken ? '弱点击破' : '韧性未击破') + (entity.toughnessLocked ? ' · 韧性锁定' : '')));
    }
    const layer = entity.extraToughness;
    if (layer) readings.append(element('p', '虚拟韧性 ' + toughness(layer.remaining) + ' / ' + toughness(layer.maximum)));
    for (const mod of snapshot.modifiers) {
      if (mod.holder === definition.id && mod.implant) readings.append(element('p', '植入弱点 ' + elementNames[mod.implant] + ' · ' + unitName(mod.source)));
    }
    if (definition.weaknesses?.length)
      readings.append(element('p', `弱点 ${definition.weaknesses.map((key) => elementNames[key]).join('、')}`));
    for (const { name, value, max, holder, description, display } of resources) {
      const reading = display === 'integer' ? format(Math.trunc(value)) : format(value);
      const valueLabel = max === undefined ? reading : `${reading} / ${format(max)}`;
      readings.append(element('p', `${name} ${valueLabel}${holder === selectedId ? '' : ` · ${unitName(holder)}`}`));
      if (description) readings.append(element('p', description, 'battle-muted'));
    }
    const attributeTable = (attrs: typeof attributes) => table(
      ['属性', '白值', '蓝字', '可转化', '转化所得', '有效值', '来源'],
      attrs.map((stat) => {
        const { ref, seed, value } = stat.effective;
        const key = ref.stat;
        const locked = seed.mode === 'split' && seed.effectiveOverride !== undefined;
        return [
          statNames[key] ?? key, formatStat(key, stat.white),
          formatStat(key, stat.white === undefined ? undefined : value - stat.white),
          formatStat(key, stat.convertible), formatStat(key, stat.converted),
          formatStat(key, value) + (locked ? '（锁定）' : ''), statSources(stat.effective),
        ];
      }),
    );
    const attrGroups = [
      ['基础属性', attributes.filter(({ effective }) => flatStats.has(effective.ref.stat))],
      ['进阶属性', attributes.filter(({ effective }) => !flatStats.has(effective.ref.stat) && !elementalStats.has(effective.ref.stat))],
      ['各属性增伤', attributes.filter(({ effective }) => elementalStats.has(effective.ref.stat))],
    ] as const;
    const groups = element('div', undefined, 'battle-target-attributes');
    for (const [label, attrs] of attrGroups) if (attrs.length) groups.append(element('h4', label), attributeTable(attrs));
    if (definition.resistances && Object.keys(definition.resistances).length) {
      groups.append(element('h4', '各属性基础抗性'), table(['属性', '抗性'],
        (Object.entries(definition.resistances) as [DamageElement, number][]).map(([key, value]) => [elementNames[key], percent(value)])));
    }
    const diagnostics = details('单位诊断', { id: definition.id, counters, ag: entity.ag, turns: entity.turns });
    if (definition.team === 'enemy' && groups.childElementCount) diagnostics.append(groups);
    const statuses = element('section', undefined, 'battle-target-effects');
    statuses.append(element('h4', '持续效果'));
    const visible = effects.filter(({ visible }) => visible !== false);
    for (const [kind, label] of Object.entries(effectNames)) {
      const matching = visible.filter((effect) => effect.kind === kind);
      if (matching.length) statuses.append(element('h5', label), table(['名称与数值', '来源', '层数', '剩余时间'],
        matching.map((effect) => {
          const effectDetail = element('details');
          const terms = effect.values?.map(({ label, value, format: mode }) =>
            `${statNames[label] ?? label} ${mode === 'percent' ? percent(value) : format(value)}`) ?? [];
          effectDetail.append(element('summary', [effect.name, ...terms].join(' · ')));
          if (effect.description) effectDetail.append(element('p', effect.description));
          effectDetail.append(element('p', `持有者 ${unitName(effect.holder)} · 受益或作用目标 ${effect.recipients.map(unitName).join('、')}`));
          if (effect.parent) effectDetail.append(element('p', `父状态 ${effects.find(({ id }) => id === effect.parent)?.name ?? effect.parent}`));
          const life = effect.lifetime;
          if (life) effectDetail.append(element('p',
            `计时者 ${unitName(life.entity)} · ${life.boundary === 'start' ? '回合开始' : '回合结束'} · 余量 ${life.turns}`));
          const local = life && life.entity === definition.id && effect.holder === definition.id;
          return [effectDetail, unitName(effect.source), effect.stacks === undefined ? '—' : format(effect.stacks),
            local ? `剩余 ${life.turns} 回合` : '—'];
        })));
    }
    if (!visible.length) statuses.append(element('p', '暂无可见效果。', 'battle-muted'));
    const hidden = effects.filter(({ visible }) => visible === false);
    if (hidden.length) diagnostics.append(details('内部持续效果', hidden));
    info.replaceChildren(title, readings, statuses, ...(definition.team === 'ally' ? [groups] : []), diagnostics);
  }

  function renderHistory(rows: readonly ActionHistoryRow[], snapshot: BattleSnapshot): void {
    const scroll = historyBody.scrollTop;
    const all = element('option', '全部');
    all.value = '';
    const selectedActor = actorFilter.value;
    actorFilter.replaceChildren(all, ...snapshot.entities.map(({ definition }) => {
      const item = element('option', definition.name);
      item.value = definition.id;
      return item;
    }));
    actorFilter.value = [...actorFilter.options].some(({ value }) => value === selectedActor) ? selectedActor : '';
    const visible = rows.filter((row) => kindFilters.get(row.kind)?.checked && (!randomOnly.checked || row.randomCount > 0) &&
      (!actorFilter.value || row.context.actor === actorFilter.value));
    const names = new Map(snapshot.entities.map(({ definition }) => [definition.id, definition.name]));
    const list = table(['#', '行动值', '间隔', '类型', '执行者', '行动', '伤害'], visible.map((row) => {
      const choose = () => { selectedCheckpoint = undefined; selectedAction = row.id; refreshSelection(); };
      const select = button(row.label, choose, 'battle-row-action');
      select.setAttribute('aria-pressed', String(row.id === selectedAction));
      const actor = element('span', names.get(row.context.actor ?? '') ?? row.context.actor ?? '系统');
      if (row.randomCount) actor.append(' ', element('span', `随机×${row.randomCount}`, 'battle-badge random'));
      return [String(row.number), formatAV(row.av), '+' + formatAV(row.deltaAV), badge(row.kind), actor, select,
        row.damage ? format(row.damage) : '—'];
    }));
    for (const [index, row] of Array.from(list.tBodies[0]!.rows).entries()) {
      const action = visible[index]!;
      row.dataset.selected = String(action.id === selectedAction);
      row.addEventListener('click', (event) => {
        if (event.target instanceof Element && event.target.closest('button')) return;
        selectedCheckpoint = undefined;
        selectedAction = action.id;
        refreshSelection();
      });
    }
    historyBody.replaceChildren(list);
    if (!visible.length) historyBody.append(element('p', '此筛选下暂无行动。', 'battle-muted'));
    historyBody.scrollTop = scroll;
  }

  function renderTimeline(snapshot: BattleSnapshot, name: (id: string) => string): void {
    const sequence = snapshot.actionOrder;
    const current = sequence.current;
    const turn = sequence.naturalTurn;
    order.replaceChildren();
    if (current) {
      const actor = name(current.context.actor ?? '系统');
      const label = current.label.startsWith(actor + ' · ') ? current.label : `${actor} · ${current.label}`;
      order.append(element('p', `当前执行 · ${label} · ${executionPhases[current.phase] ?? current.phase}`, 'battle-execution'));
    }
    if (turn) {
      order.append(element('p', `自然回合 · ${name(turn.actor)} · ${turn.id}${turn.suspended ? ' · 挂起' : ''}`, 'battle-muted'));
      for (const { label, action } of turn.subsequent) order.append(element('p', `${label} · ${action}`, 'battle-subsequent'));
    }
    if (sequence.suspended.length) order.append(details('挂起的执行位置', sequence.suspended));
    requests.replaceChildren();
    if (sequence.pending.length) requests.append(element('h3', '待执行请求'), table(
      ['执行者', '请求', '阶段与等待条件'], sequence.pending.map((entry) => [
        name(entry.actor), details(entry.label, { id: entry.id, source: entry.cause, context: entry.context }), entry.runnable ? '可执行' : requestStages[entry.waiting ?? ''] ?? entry.waiting ?? entry.stage,
      ]),
    ));
    if (sequence.natural.length) order.append(table(['单位', '剩余 AV', '有效速度', '拉推资格'], sequence.natural.flatMap((group) =>
      group.actions.map((action) => [
        name(action.entity) + (group.candidates.length > 1 && group.candidates.includes(action.id) ? ' · 同 AV 候选' : ''),
        formatAV(group.remainingAV), formatAV(action.effectiveSpeed), action.eligible ? '可用' : '锁定',
      ]),
    )));
    const relations = sequence.natural.flatMap((group) => group.relations.map(({ before, after }) => [
      name(group.actions.find(({ id }) => id === before)!.entity), name(group.actions.find(({ id }) => id === after)!.entity),
    ]));
    if (relations.length) order.append(table(['已知先手', '后手'], relations));
  }

  function render(): void {
    const live = battle.snapshot();
    const rows = battle.actionHistory();
    const allHistory = battle.history();
    const row = rows.find(({ id }) => id === selectedAction);
    const checkpoint = historyCheckpoint(row);
    const snapshot = checkpoint?.snapshot ?? live;
    const traceIds = new Set(row?.trace);
    const history = allHistory.filter(({ sequence }) => (!row || traceIds.has(sequence)) &&
      (!selectedCheckpoint || !checkpoint || sequence <= checkpoint.trace));
    const name = (id: string) => snapshot.entities.find(({ definition }) => definition.id === id)?.definition.name ??
      live.entities.find(({ definition }) => definition.id === id)?.definition.name ?? id;
    const occupants = snapshot.entities.filter(isFormationOccupant);
    if (!snapshot.entities.some(({ definition }) => definition.id === selectedId))
      selectedId = (occupants[0] ?? snapshot.entities[0])?.definition.id;
    location.textContent = scenarios?.scenarios.find(({ id }) => id === scenarioKey(definition.id))?.location ??
      '混沌回忆 / 物竞天择 / 第十二层 · 节点二';
    scenario?.set(scenarioKey(definition.id));
    const currentCheckpoint = element('option', '跟随所选行动');
    currentCheckpoint.value = '';
    checkpointPicker.replaceChildren(currentCheckpoint, ...battle.inspectionCheckpoints().toReversed().map((entry) => {
      const option = element('option', `#${entry.trace} · ${entry.window?.label ?? checkpointNames[entry.boundary]} · AV ${formatAV(entry.av)}`);
      option.value = entry.id;
      return option;
    }));
    checkpointPicker.value = selectedCheckpoint ?? '';
    progress.replaceChildren(...[
      ['实时状态', states[live.status]], ['波次 / 轮次', `${waveLabel(live)} / ${live.cycle}`], ['累计 AV', formatAV(live.av)],
      ['战技点', `${live.points} / ${live.pointLimit}`], ['自然回合', live.active ? name(live.active) : '—'],
      ['实际执行', live.actionOrder.current?.context.actor ? name(live.actionOrder.current.context.actor) : '—'],
    ].map(([label, value]) => {
      const item = element('div');
      item.append(element('dt', label), element('dd', value));
      return item;
    }));
    next.disabled = advance.disabled = live.status !== 'running';
    input.replaceChildren();
    if (live.diagnostic) input.append(element('p', live.diagnostic, 'error'));
    if (live.window) {
      const window = live.window;
      const choices = element('div', undefined, 'battle-actions');
      choices.append(...window.options.map((option) =>
        button(option.label, () => act(() => battle.submit(window.id, option.id)), window.kind === 'postAction' ? 'primary' : 'subtle')));
      input.append(element('h3', window.label), choices);
    }
    const ultimates = live.window?.ultimates ?? battle.ultimateOptions();
    if (ultimates.length > 0) {
      const ready = element('div', undefined, 'battle-actions');
      const verb = live.window?.ultimate === 'interrupt' ? '插入' : '排入';
      ready.append(...ultimates.map((option) =>
        button(`${verb} ${option.label}`, () => act(() => battle.queueUltimate(option.actor, option.skill, live.window?.id)), 'subtle')));
      input.append(ready);
    }
    if (live.window?.kind === 'postAction' && live.actionOrder.pending.length)
      input.append(element('p', `等待请求 · ${live.actionOrder.pending.map(({ label }) => label).join('、')}`, 'battle-muted'));
    if (live.frames.length) input.append(details('执行栈', live.frames));
    renderHistory(rows, live);
    detailHeading.replaceChildren();
    if (row) detailHeading.append(badge(row.kind), element('h2', `第 ${row.number} 步 · ${name(row.context.actor ?? '系统')}`),
      element('code', row.id));
    else detailHeading.append(element('h2', checkpoint?.snapshot.window?.label ?? (checkpoint ? checkpointNames[checkpoint.boundary] : '实时状态')));
    detailHeading.append(element('p', checkpoint ?
      `历史检查点 · ${waveLabel(snapshot)} · AV ${formatAV(snapshot.av)} · 第 ${snapshot.cycle} 轮 · 战技点 ${snapshot.points} · revision ${snapshot.revision}` :
      row ? '行动尚未完成 · 状态面板显示实时读数' : `实时 revision ${snapshot.revision}`, 'battle-muted'));
    const context = checkpoint?.snapshot.window?.context ?? row?.context;
    if (context) detailHeading.append(details('行动身份与因果', context));
    if (checkpoint?.boundary !== 'input') {
      if (row?.continuations.length) detailHeading.append(details('暂停与恢复位置', row.continuations));
      if (row?.resourceChanges.length) detailHeading.append(details('本步资源与行动量变更', row.resourceChanges));
    }

    actionDamage.hidden = checkpoint?.boundary === 'input' || !row?.targets.length;
    actionDamage.replaceChildren(element('h2', '本步伤害与目标'));
    if (!actionDamage.hidden && row?.targets.length) actionDamage.append(table(['目标', '伤害'], [
      ...row.targets.map(({ entity, damage }) => [name(entity), format(damage)]),
      ['总伤害', element('strong', format(row.damage))],
    ]));
    const decisions = history.filter(({ kind }) => kind === 'decision' || kind === 'choice' || kind === 'continue' || kind === 'ultimateIntent');
    randomResults.hidden = decisions.length === 0;
    randomResults.replaceChildren(element('h2', '玩家选择与随机结果'));
    if (decisions.length) randomResults.append(table(['节点', '结果', '概率与候选'], decisions.map((event) => {
      const item = event.detail as { selected?: string; distribution?: readonly { id: string; label: string; probability: number }[] };
      const selected = item.distribution?.find(({ id }) => id === item.selected);
      return [`#${event.sequence} · ${event.label}`, selected?.label ?? item.selected ?? '入队',
        item.distribution?.map(({ label, probability }) => `${label} ${percent(probability)}`).join(' / ') ?? '—'];
    })));
    renderUnits(snapshot, occupants);
    const attacks = summarizeAttackDamage(history);
    const latest = element('option', '跟随最新攻击');
    latest.value = '';
    if (!attacks.some(({ id }) => id === selectedAttack)) selectedAttack = '';
    attackPicker.replaceChildren(latest, ...attacks.toReversed().map((attack) => {
      const option = element('option', `#${attack.firstSequence} · ${name(attack.actor)} · ${attack.label} · ${format(attack.total)}`);
      option.value = attack.id;
      return option;
    }));
    attackPicker.disabled = attacks.length === 0;
    attackPicker.value = selectedAttack;
    const attack = attacks.find(({ id }) => id === selectedAttack) ?? attacks.at(-1);
    attackBody.replaceChildren(element('p', attack
      ? `${name(attack.actor)} · ${attack.label}${snapshot.frames.some(({ id }) => id === attack.id) ? '（结算中）' : ''}`
      : '尚无伤害记录。', 'battle-muted'));
    if (attack) {
      const targets = [...attack.targets].map(([id, amount]) => ({ id, label: name(id), amount }));
      attackBody.append(table(['目标', '伤害'], [
        ...targets.map(({ label, id, amount }) => [
          targets.some((entry) => entry.id !== id && entry.label === label) ? `${label} · ${id}` : label, format(amount),
        ]),
        ['总伤害', element('strong', format(attack.total))],
      ]));
      const hitRows = history.filter(({ kind, detail }) => {
        if (kind !== 'damage') return false;
        const damage = detail as BattleDamageTrace;
        return (damage.kind !== 'break' ? damage.attack : damage.id) === attack.id;
      });
      for (const note of damageEstimates(hitRows)) attackBody.append(element('p', note));
      attackBody.append(table(['结算节点', '命中目标', '伤害'], hitRows.map((event) => {
        const damage = event.detail as BattleDamageTrace;
        return [button(`#${event.sequence} · ${damage.kind === 'super-break' ? '超击破' : damage.kind === 'elation' ? '欢愉伤害' : damage.kind === 'regular' ? (damage.trueDamage ? '真实伤害' : '第 ' + damage.hit + ' 段') : damage.modifier ? '延迟击破' : '普通击破'}`, () => {
          selectedSequence = event.sequence;
          followingTrace = false;
          records.open = true;
          render();
        }, 'subtle'), name(damage.target), format(damage.result.damage)];
      })));
    }
    renderTimeline(snapshot, name);
    renderStats(snapshot, checkpoint?.id);
    anchor.textContent = checkpoint ? `记录到历史检查点 ${checkpoint.id}` :
      row ? '行动完成后可登记该历史状态' : `记录到实时 revision ${live.revision}`;
    const visible = traceFilter.read() === 'all' ? history : history.filter(({ kind }) => kind === 'damage');
    if (followingTrace || !visible.some(({ sequence }) => sequence === selectedSequence))
      selectedSequence = visible.at(-1)?.sequence;
    tracePicker.replaceChildren(...visible.toReversed().map((event) => {
      const item = element('option', `#${event.sequence} · ${statusNames[event.kind] ?? event.kind} · ${event.label}`);
      item.value = String(event.sequence);
      return item;
    }));
    tracePicker.disabled = visible.length === 0;
    const event = visible.find(({ sequence }) => sequence === selectedSequence);
    if (event) tracePicker.value = String(event.sequence);
    eventBody.replaceChildren(event ? damageDetail(event, snapshot.entities) : element('p', '此筛选下暂无节点。', 'battle-muted'));
    const evidenceRows = observations.toSorted((a, b) => a.sequence - b.sequence);
    const difference = evidenceRows.find((record) => Math.abs(record.simulated - record.observed) > record.tolerance);
    evidenceResults.replaceChildren();
    if (evidenceRows.length > 0) evidenceResults.append(
      element('p', difference ? `首次记录差异 · #${difference.sequence} · ${difference.subject}` : '已记录观察在输入的显示容差内一致。', 'battle-muted'),
      table(['节点', '观察项', '游戏', '模拟', '差值', '容差'], evidenceRows.map((record) => [
        button(`#${record.sequence}`, () => {
          traceFilter.set('all');
          followingTrace = false;
          const anchor = record.checkpoint ? battle.checkpoint(record.checkpoint) : undefined;
          selectedCheckpoint = anchor?.id;
          selectedAction = anchor?.action;
          selectedSequence = record.sequence;
          records.open = true;
          render();
        }, 'subtle'), `${record.subject} · ${metricNames[record.metric]}`, format(record.observed),
        format(record.simulated), format(record.simulated - record.observed), format(record.tolerance),
      ])),
    );
  }

  render();
}
