import { createWaveOneDefinition } from '../battle/scene.js';
import { BattleRuntime } from '../battle/runtime.js';
import { formatBattleNumber as format, formatBattlePercent as percent, formatBattleToughness as toughness, summarizeAttackDamage } from '../battle/presentation.js';
import type { BattleReplay } from '../battle/runtime.js';
import type { BattleDamageTrace, BattleDefinition, BattleSnapshot, EntityState, Mode, TraceEntry } from '../battle/types.js';
import type { StatBreakdown } from '../stat/types.js';
import { button, element, labeled, selectField } from './controls.js';

const states: Record<BattleSnapshot['status'], string> = {
  running: '可推进', waiting: '等待输入', waveCleared: '第一波已清除', defeat: '我方战败', blocked: '结算中止',
};
const statNames: Readonly<Record<string, string>> = {
  hp: '生命上限', atk: '攻击力', def: '防御力', spd: '速度',
  crit_rate: '暴击率', crit_dmg: '暴击伤害', break_dmg: '击破特攻', break_efficiency: '弱点击破效率',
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
const metricNames: Readonly<Record<Metric, string>> = {
  cut: '理论伤害', hp: '当前 HP', energy: '能量', toughness: '韧性', points: '战技点', av: '累计 AV',
};
type Metric = 'cut' | 'hp' | 'energy' | 'toughness' | 'points' | 'av';
const flatStats = new Set(['hp', 'atk', 'def', 'spd']);

function formatStat(stat: string, value: number | undefined): string {
  if (value === undefined) return '—';
  return flatStats.has(stat) ? format(value) : percent(value);
}

interface Observation {
  readonly revision: number;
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
  } else {
    for (const term of damage.result.breakBoost.terms) terms.add(term);
  }
  const name = (id: string) => entities.find((entity) => entity.definition.id === id)?.definition.name ?? id;
  const description = damage.kind === 'regular'
    ? '第 ' + damage.hit + ' 段'
    : '来源命中 ' + damage.origin.cause + (damage.modifier ? ' · 状态 ' + damage.modifier : '');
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
  if (damage.kind === 'regular' && damage.toughness.base > 0) {
    const raw = damage.toughness;
    result.append(table(['基础削韧', '潜在削韧', '实际削韧'], [[toughness(raw.base), toughness(raw.potential), toughness(raw.applied)]]));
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
      typeof record.metric !== 'string' || !Object.hasOwn(metricNames, record.metric) ||
      typeof record.revision !== 'number' || !Number.isSafeInteger(record.revision) || record.revision < 0 ||
      typeof record.sequence !== 'number' || !Number.isSafeInteger(record.sequence) || record.sequence < 0 ||
      typeof record.subject !== 'string' || !Number.isFinite(record.observed) || !Number.isFinite(record.simulated))
      throw new Error('游戏观察记录有无效字段');
    return record as Observation;
  });
  return { replay: input.battle as BattleReplay, observations };
}

export function mountBattleInspector(host: HTMLElement, definition: BattleDefinition = createWaveOneDefinition()): void {
  const page = element('main', undefined, 'battle-page');
  const summary = element('header', undefined, 'battle-summary');
  const progress = element('dl', undefined, 'battle-progress');
  const note = element('p', '普通弱点击破 · 首波结束时停止', 'battle-scope');
  const alert = element('p', undefined, 'error');
  alert.setAttribute('role', 'alert');
  alert.hidden = true;
  summary.append(element('p', '混沌回忆 / 物竞天择 / 第十二层 · 节点二', 'battle-location'),
    element('h1', '战斗检查器'), note, progress);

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
  const next = button('下一个检查点', () => act(() => { battle.step(); }), 'subtle');
  const advance = button('推进到输入', () => act(() => { battle.advance(); }), 'primary');
  const restart = button('重新开战', () => act(() => {
    const value = seed.valueAsNumber;
    battle = new BattleRuntime(definition, { mode: mode.read(), seed: value });
    selectedId = undefined;
    selectedSequence = undefined;
    selectedAttack = '';
    followingTrace = true;
    observations = [];
  }), 'subtle');
  configuration.append(mode.element, labeled('种子', seed), restart);
  actions.append(advance, next);
  control.append(configuration, actions, input);

  const stats = panel('单位明细', 'battle-inspect');
  const info = element('div');
  stats.append(info);

  const timeline = panel('行动顺序', 'battle-timeline');
  const order = element('ol', undefined, 'battle-order');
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

  const records = panel('结算轨迹', 'battle-records');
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
  const evidence = panel('游戏观察', 'battle-evidence');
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
  evidence.append(observationFields, evidenceResults);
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
    battle = BattleRuntime.replay(definition, transfer.replay);
    mode.set(transfer.replay.mode);
    seed.value = String(transfer.replay.seed);
    observations = transfer.observations;
    selectedId = undefined;
    selectedSequence = undefined;
    selectedAttack = '';
    followingTrace = true;
    exchangeStatus.textContent = '已还原回放检查点';
  }), 'subtle'));
  exchange.append(element('summary', '回放导入与导出'), labeled('回放 JSON', json), exchangeActions, exchangeStatus);

  const grid = element('div', undefined, 'battle-grid');
  grid.append(control, overview, attackDamage, timeline, stats, records, evidence, exchange);
  page.append(summary, alert, grid);
  host.replaceChildren(page);

  let battle = new BattleRuntime(definition);
  let selectedId: string | undefined;
  let selectedSequence: number | undefined;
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

  function recordObservation(): void {
    const snapshot = battle.snapshot();
    const history = battle.history();
    const entity = snapshot.entities.find(({ definition }) => definition.id === selectedId);
    const key = metric.read();
    let event = history.at(-1);
    let value: number | undefined;
    let subject = '战斗';
    if (key === 'cut') {
      event = history.find((entry) => entry.sequence === selectedSequence);
      if (event?.kind === 'damage') {
        value = (event.detail as BattleDamageTrace).result.damage;
        subject = event.label;
      }
    } else if (key === 'points' || key === 'av') value = snapshot[key];
    else if (entity) {
      value = key === 'toughness' ? entity.toughness / 3 : entity[key];
      subject = entity.definition.name;
    }
    if (value === undefined || !Number.isFinite(observed.valueAsNumber) || observed.valueAsNumber < 0)
      throw new Error('请选择可核对的单位或伤害节点，并填写非负游戏读数');
    if (!Number.isFinite(tolerance.valueAsNumber) || tolerance.valueAsNumber < 0)
      throw new Error('显示容差必须是非负数');
    const revision = key === 'cut' && event ? event.revision : snapshot.revision;
    const sequence = event?.sequence ?? 0;
    observations = observations.filter((record) => record.sequence !== sequence ||
      record.metric !== key || record.subject !== subject);
    observations.push({
      revision, sequence, metric: key, subject, observed: observed.valueAsNumber,
      simulated: value, tolerance: tolerance.valueAsNumber,
    });
    observed.value = '';
  }

  function renderUnits(snapshot: BattleSnapshot): void {
    units.replaceChildren(...(['ally', 'enemy'] as const).map((team) => {
      const group = element('section', undefined, `battle-unit-group ${team}`);
      const cards = snapshot.entities.filter((entity) => entity.definition.team === team).map((entity) => {
        const { id, name, energyMax } = entity.definition;
        const card = button('', () => { selectedId = id; render(); }, 'battle-unit');
        card.setAttribute('aria-pressed', String(id === selectedId));
        if (id === snapshot.active) card.setAttribute('data-active', '');
        const numberCells = [`HP ${format(entity.hp)} / ${format(entity.maxHp)}`];
        if (energyMax !== undefined && energyMax > 0) numberCells.push(`能量 ${format(entity.energy)} / ${format(energyMax)}`);
        if ((entity.definition.toughness ?? 0) > 0)
          numberCells.push(`韧性 ${toughness(entity.toughness)} / ${toughness(entity.definition.toughness ?? 0)}`);
        card.append(element('strong', name), hpBar(entity), element('span', numberCells.join(' · ')));
        return card;
      });
      group.append(element('h3', team === 'ally' ? '我方' : '敌方'), ...cards);
      return group;
    }));
  }

  function renderStats(snapshot: BattleSnapshot): void {
    const entity = snapshot.entities.find(({ definition }) => definition.id === selectedId);
    if (!entity) {
      info.replaceChildren(element('p', '选择单位查看属性与效果。'));
      return;
    }
    const attrs = battle.inspect(entity.definition.id);
    info.replaceChildren(element('h3', `${entity.definition.name} · Lv.${entity.definition.level}`), table(
      ['属性', '白值', '可转化', '转化所得', '有效值', '来源'],
      attrs.map((stat) => {
        const key = stat.effective.ref.stat;
        return [
          statNames[key] ?? key, formatStat(key, stat.white), formatStat(key, stat.convertible),
          formatStat(key, stat.converted), formatStat(key, stat.effective.value), statSources(stat.effective),
        ];
      }),
    ));
    const modifiers = snapshot.modifiers.filter((modifier) => modifier.holder === entity.definition.id);
    if (modifiers.length > 0) info.append(element('h3', '当前状态'), table(
      ['状态', '施加者', '层数', '持续条件', '明细'],
      modifiers.map((modifier) => [
        modifier.name, modifier.source, String(modifier.stacks ?? 1),
        modifier.lifetime ? `${modifier.lifetime.entity} · 剩余 ${modifier.lifetime.turns} 次` : '不限回合',
        details(modifier.key, modifier),
      ]),
    ));
    if (Object.keys(entity.counters).length > 0) info.append(details('专属资源', entity.counters));
  }

  function render(): void {
    const snapshot = battle.snapshot();
    const history = battle.history();
    const name = (id: string) => snapshot.entities.find((entity) => entity.definition.id === id)?.definition.name ?? id;
    selectedId ??= snapshot.entities[0]?.definition.id;
    progress.replaceChildren(...[
      ['状态', states[snapshot.status]], ['轮次', String(snapshot.cycle)], ['累计 AV', format(snapshot.av)],
      ['战技点', `${snapshot.points} / ${snapshot.pointLimit}`], ['当前行动', snapshot.active ? name(snapshot.active) : '—'],
    ].map(([label, value]) => {
      const item = element('div');
      item.append(element('dt', label), element('dd', value));
      return item;
    }));
    next.disabled = advance.disabled = snapshot.status !== 'running';
    input.replaceChildren();
    if (snapshot.diagnostic) input.append(element('p', snapshot.diagnostic, 'error'));
    if (snapshot.window) {
      const window = snapshot.window;
      const choices = element('div', undefined, 'battle-actions');
      choices.append(...window.options.map((option) =>
        button(option.label, () => act(() => battle.submit(window.id, option.id)), 'subtle')));
      input.append(element('h3', window.label), choices);
    }
    const ultimates = battle.ultimateOptions();
    if (ultimates.length > 0) {
      const ready = element('div', undefined, 'battle-actions');
      const verb = snapshot.window?.ultimate === 'interrupt' ? '插入' : '排入';
      ready.append(...ultimates.map((option) =>
        button(`${verb} ${option.label}`, () => act(() => battle.queueUltimate(option.actor, option.skill)), 'subtle')));
      input.append(element('h3', `可${verb}终结技`), ready);
    }
    if (snapshot.frames.length) input.append(details('执行栈', snapshot.frames));
    renderUnits(snapshot);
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
    }
    order.replaceChildren(...snapshot.queue.map((actor) => {
      const item = element('li');
      item.append(element('span', name(actor.entity)), element('strong', `${format(actor.remainingAV)} AV`));
      return item;
    }));
    requests.replaceChildren();
    if (snapshot.requests.length) requests.append(element('h3', '待执行请求'), table(
      ['执行者', '请求', '阶段', '因果'],
      snapshot.requests.map((entry) => [name(entry.actor), entry.label, requestStages[entry.stage] ?? entry.stage, entry.cause]),
    ));
    renderStats(snapshot);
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
    const rows = observations.toSorted((a, b) => a.sequence - b.sequence);
    const difference = rows.find((record) => Math.abs(record.simulated - record.observed) > record.tolerance);
    evidenceResults.replaceChildren();
    if (rows.length > 0) evidenceResults.append(
      element('p', difference ? `首次记录差异 · #${difference.sequence} · ${difference.subject}` : '已记录观察在输入的显示容差内一致。', 'battle-muted'),
      table(['节点', '观察项', '游戏', '模拟', '差值', '容差'], rows.map((record) => [
        button(`#${record.sequence}`, () => {
          traceFilter.set('all');
          followingTrace = false;
          selectedSequence = record.sequence;
          render();
        }, 'subtle'), `${record.subject} · ${metricNames[record.metric]}`, format(record.observed),
        format(record.simulated), format(record.simulated - record.observed), format(record.tolerance),
      ])),
    );
  }

  render();
}
