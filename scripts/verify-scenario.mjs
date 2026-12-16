import { recordedOpening } from './recorded-opening.mjs';
import { damageEstimates } from '../dist/headless/battle/presentation.js';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { verificationExitCode } from '../dist/headless/cli/verification-exit.js';
import { parseArgs } from 'node:util';

const scenarios = new Set(['archer-moc', 'remembrance-moc', 'break-moc', 'acheron-moc']);

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

function verifyOperations(battle, operations, mode) {
  let since = battle.history().length;
  let snapshot = battle.advance();
  const steered = [];
  for (const operation of operations) {
    if (mode === 'seeded' && operation.source === 'observedRandom') continue;
    const { window } = snapshot;
    const { id, pts } = operation;
    const match = window && Object.entries(operation.window).every(([key, value]) => window[key] === value);
    // An observed winner can become deterministic when timeline ordering is refined.
    if (!match && operation.kind === 'choice' && operation.window.kind === 'avTie' &&
      operation.selectedActor && snapshot.active === operation.selectedActor && window?.kind !== 'avTie') {
      const starts = battle.history().slice(since).filter(event => event.kind === 'turnStarted');
      if (starts.length === 1 && starts[0].context.actor === operation.selectedActor) {
        since = battle.history().length;
        continue;
      }
    }
    if (!match) {
      return {
        snapshot, steered, id, pts, reason: '观察到的操作与当前输入窗口无法对齐',
        expected: operation.window, actual: window,
      };
    }
    if (operation.kind === 'ultimate') {
      if (!battle.ultimateOptions().some(option => option.actor === operation.actor && option.skill === operation.skill)) {
        return { snapshot, steered, id, pts, reason: '观察到的终结技当前无法排入', actual: window };
      }
      battle.queueUltimate(operation.actor, operation.skill, window.id);
    } else {
      const selected = window.kind === 'avTie' && operation.selectedActor !== undefined
        ? snapshot.queue.find(item => item.entity === operation.selectedActor)?.id : operation.selected;
      if (!window.options.some(({ id }) => id === selected)) {
        const observed = operation.selectedActor ?? operation.selected;
        return {
          snapshot, steered, id, pts, reason: `观察到的选择 ${observed} 不是当前合法选项`,
          expected: { ...operation.window, selected: observed }, actual: window,
        };
      }
      if (window.aiOptions && !window.aiOptions.includes(selected)) {
        steered.push({ id: operation.id, pts: operation.pts, window: window.id, actor: window.actor, selected, aiOptions: window.aiOptions });
      }
      battle.submit(window.id, selected);
    }
    since = battle.history().length;
    snapshot = battle.advance();
  }
  return { snapshot, steered };
}

function probeBranches(engine, definition, battle, budget, followingOperations, examples, witnessReplays) {
  const queue = [];
  const traces = [];
  const interruptionPts = [];
  const steered = new Map();
  const interruptions = new Map();
  let explored = 0;
  let blocked = 0;
  let completed = 0;
  let incompatibleOperations = 0;
  const exampleAt = (candidate, window) => examples.find(({ label, actor, occurrence }) => window?.label === label &&
    (actor === undefined || window.context.actor === actor) && (occurrence === undefined ||
      candidate.history().filter(event => event.kind === 'window' && event.label === label &&
        (actor === undefined || event.context.actor === actor)).length === occurrence));
  const applyExample = (origin, example) => {
    const { selections } = example;
    if (selections.length > budget - explored) return undefined;
    const candidate = engine.BattleRuntime.replay(definition, origin.exportReplay());
    for (const selected of selections) {
      const { window } = candidate.snapshot();
      if (window?.kind !== 'decision' || !window.options.some(({ id }) => id === selected)) {
        incompatibleOperations++;
        return undefined;
      }
      candidate.submit(window.id, selected);
      candidate.advance();
      explored++;
    }
    return candidate;
  };
  const finish = candidate => {
    let operations = followingOperations;
    for (;;) {
      const continuation = verifyOperations(candidate, operations, 'observed');
      for (const entry of continuation.steered) steered.set(entry.id, entry);
      if (continuation.id) {
        incompatibleOperations++;
        const { id, pts, reason, expected, actual, snapshot } = continuation;
        interruptions.set(id, { id, pts, reason, expected, actual, status: snapshot.status });
        traces.push(engine.projectSimulationPoints(candidate));
        interruptionPts.push(pts);
        return;
      }
      if (continuation.snapshot.status === 'blocked') {
        blocked++;
        return;
      }
      const example = exampleAt(candidate, continuation.snapshot.window);
      const next = example && applyExample(candidate, example);
      if (!next) {
        traces.push(engine.projectSimulationPoints(candidate));
        // Witness 0 is the primary path. Interrupted traces occupy indices but cannot be exported.
        witnessReplays?.set(traces.length, candidate.exportReplay());
        interruptionPts.push(undefined);
        completed++;
        return;
      }
      candidate = next;
      operations = example.afterChoices ?? [];
    }
  };
  const enqueue = (candidate, window) => {
    const replay = candidate.exportReplay();
    for (const { id } of window.options.toReversed()) queue.push({ replay, selected: id });
  };
  const initial = battle.snapshot().window;
  const initialExample = exampleAt(battle, initial);
  if (initialExample) {
    const candidate = applyExample(battle, initialExample);
    if (candidate) finish(candidate);
  }
  if (initial?.kind === 'decision') enqueue(battle, initial);
  while (queue.length && explored < budget) {
    const { replay, selected } = queue.pop();
    const candidate = engine.BattleRuntime.replay(definition, replay);
    candidate.submit(candidate.snapshot().window.id, selected);
    explored++;
    const next = candidate.advance();
    if (next.status === 'blocked') blocked++;
    else if (next.window?.kind === 'decision') enqueue(candidate, next.window);
    else finish(candidate);
  }
  return { traces, interruptionPts, summary: { budget, explored, blocked, incompatibleOperations, completed, pending: queue.length,
    steered: [...steered.values()], interruptions: [...interruptions.values()],
  } };
}

async function main() {
  const { values, positionals } = parseArgs({
    options: {
      functional: { type: 'boolean' }, help: { type: 'boolean' }, replay: { type: 'string' }, json: { type: 'boolean' },
      strict: { type: 'boolean' }, mode: { type: 'string' },
      'out-replay': { type: 'string' }, 'steer-enemies': { type: 'boolean' },
      resume: { type: 'string' }, branches: { type: 'string' }, 'out-witness': { type: 'string' },
    },
    allowPositionals: true,
  });
  if (values.help) {
    console.log('node scripts/verify-scenario.mjs <archer-moc|remembrance-moc|break-moc|acheron-moc> [--functional] [--replay file] [--out-replay file] [--out-witness file] [--mode observed|seeded] [--steer-enemies] [--branches N] [--resume file] [--strict] [--json]');
    return;
  }
  if (values.replay !== undefined && !values.replay.trim()) throw new Error('回放路径不能为空');
  const [scenario] = positionals;
  if (positionals.length !== 1 || !scenarios.has(scenario)) throw new Error('请选择 archer-moc、remembrance-moc、break-moc 或 acheron-moc');
  values.mode ??= values.functional ? 'seeded' : 'observed';
  if (values.mode !== 'observed' && values.mode !== 'seeded') throw new Error('--mode 需要 observed 或 seeded');
  const branchBudget = values.branches === undefined ? 0 : Number(values.branches);
  if (scenario === 'acheron-moc' && !values.functional) {
    const { search } = await import('./search-observed.mjs');
    if (values.mode !== 'observed' || values['steer-enemies'])
      throw new Error('黄泉录像使用 observed 模式，敌方行动由 Runtime 决定');
    const report = await search(scenario, values);
    console.log(JSON.stringify(report, null, values.json ? 0 : 2));
    if (!report.prefixMatched || values.strict && !report.completeWitness) process.exitCode = 2;
    return;
  }
  const maxBranches = scenario === 'break-moc' ? 512 : 256;
  if (!Number.isSafeInteger(branchBudget) || branchBudget < 0 || branchBudget > maxBranches) {
    throw new Error('--branches 需要 0 至 ' + maxBranches + ' 的整数预算');
  }
  const location = (file) => new URL(`../scenarios/${scenario}/${file}`, import.meta.url);
  if (values.functional) {
    if (values.mode !== 'seeded' || !['break-moc', 'acheron-moc'].includes(scenario) || branchBudget || values['out-witness'] || values['steer-enemies'] || values.strict) throw new Error('功能回放仅支持 break-moc 和 acheron-moc，不支持录像验收选项');
    const engine = await import('../dist/headless/index.js');
    const { verify } = await import(location('functional.mjs'));
    const replay = values.replay ? await readJson(values.replay) : undefined;
    if (values.replay && (!replay || replay.scenarioKey !== scenario)) throw new Error('回放场景不匹配');
    const definition = replay ? engine.definitionForReplay(replay) : engine.createScenarioDefinition(scenario);
    const { report, inputs } = verify(engine, definition, replay);
    if (values['out-replay']) await writeFile(values['out-replay'], JSON.stringify(inputs) + '\n', { flag: 'wx' });
    console.log(JSON.stringify(report, null, values.json ? 0 : 2));
    if (!report.deterministic || report.status !== 'victory' || report.wave !== 2) process.exitCode = 1;
    return;
  }
  if (scenario === 'break-moc' && !existsSync(location('video-evidence.json'))) {
    const message = '缺少漆黑残响录像证据，使用 --functional 运行无秘技功能测试';
    console.log(values.json ? JSON.stringify({ scenario, status: 'unavailable', diagnostic: message }) : message);
    process.exitCode = 2;
    return;
  }
  const [engine, observations, operations, video] = await Promise.all([
    import('../dist/headless/index.js'),
    readJson(location('observations.json')),
    readJson(location('operations.json')),
    readJson(location('video-evidence.json')),
  ]);
  if (!engine.compareObservations || !engine.projectSimulationPoints) throw new Error('请先构建包含录像验证模块的 Headless 入口');
  if (!Array.isArray(observations) || !Array.isArray(operations.choices) || !Array.isArray(operations.party) ||
    operations.scenario !== scenario || video.id !== scenario) {
    throw new Error('录像验收文件结构或场景标识不一致');
  }
  const anchorIds = new Set();
  for (const observation of observations) {
    if (anchorIds.has(observation.id) || observation.evidence.video !== video.id ||
        !Number.isSafeInteger(observation.evidence.pts) || observation.evidence.pts < video.firstPts ||
        observation.evidence.pts > video.lastPts) {
      throw new Error(`录像观测标识或 PTS 无效：${observation.id}`);
    }
    anchorIds.add(observation.id);
  }
  const followingOperations = operations.afterRandomChoices ?? [];
  const candidateExamples = operations.candidateRandomChoices ?? [];
  if (!Array.isArray(candidateExamples) || candidateExamples.some(({ label, actor, occurrence, selections, afterChoices }) =>
    typeof label !== 'string' || (actor !== undefined && typeof actor !== 'string') ||
    (occurrence !== undefined && (!Number.isSafeInteger(occurrence) || occurrence < 1)) ||
    !Array.isArray(selections) || selections.length === 0 ||
    selections.some(selected => typeof selected !== 'string') || (afterChoices !== undefined && !Array.isArray(afterChoices)))) {
    throw new Error('随机候选需要起点窗口名称及有序的候选选项');
  }
  for (const operation of [...operations.choices, ...followingOperations, ...candidateExamples.flatMap(item => item.afterChoices ?? [])]) {
    if ((operation.kind !== 'choice' && operation.kind !== 'ultimate') || !operation.window?.kind ||
      !Number.isSafeInteger(operation.pts) || operation.pts < video.firstPts || operation.pts > video.lastPts) {
      throw new Error(`录像操作或 PTS 无效：${operation.id}`);
    }
  }
  if (scenario === 'break-moc' && (!Array.isArray(operations.techniques) ||
    operations.techniques.some(({ actor, pts }, i, list) => !operations.party.includes(actor) ||
      !Number.isSafeInteger(pts) || pts < video.firstPts || pts > video.lastPts || (i && pts <= list[i - 1].pts)))) {
    throw new Error('录像秘技顺序或 PTS 无效');
  }
  let definition;
  try {
    if (engine.createScenarioDefinition) definition = engine.createScenarioDefinition(scenario, {
      enemySteering: values['steer-enemies'], opening: recordedOpening(operations),
    });
    else if (scenario === 'archer-moc') definition = engine.createWaveOneDefinition();
  } catch (error) {
    if (!(error instanceof Error) || scenario !== 'remembrance-moc' || error.message !== `未知战斗场景 ${scenario}`) throw error;
    return reportUnavailable(scenario, video, observations, error.message, values);
  }
  if (!definition) return reportUnavailable(scenario, video, observations, 'Headless 场景定义尚未提供', values);
  const party = definition.entities.filter(({ team, summoner }) => team === 'ally' && summoner === undefined)
    .toSorted((left, right) => left.slot - right.slot).map(({ id }) => id);
  if (JSON.stringify(party) !== JSON.stringify(operations.party)) {
    throw new Error('录像操作记录的站位与锁定场景定义不一致');
  }
  let battle;
  let mode = values.mode;
  let interruption;
  let steered;
  if (values.replay) {
    const replay = await readJson(values.replay);
    if (replay.scenarioKey !== scenario) throw new Error('回放场景不匹配');
    definition = engine.definitionForReplay(replay);
    battle = engine.BattleRuntime.replay(definition, replay);
    mode = replay.mode;
  } else {
    battle = new engine.BattleRuntime(definition, { mode: values.mode });
    const progress = verifyOperations(battle, operations.choices, values.mode);
    steered = progress.steered;
    if (progress.id) interruption = { id: progress.id, pts: progress.pts, reason: progress.reason,
      expected: progress.expected, actual: progress.actual, status: progress.snapshot.status };
  }
  const snapshot = battle.snapshot();
  const { status, diagnostic, window } = snapshot;
  const branchOperations = values.replay || interruption ? [] : followingOperations;
  const branchExamples = values.replay || interruption ? [] : candidateExamples;
  const witnessReplays = values['out-witness'] ? new Map() : undefined;
  const branches = branchBudget > 0
    ? probeBranches(engine, definition, battle, branchBudget, branchOperations, branchExamples, witnessReplays)
    : undefined;
  const primary = engine.projectSimulationPoints(battle);
  const report = engine.compareObservations(observations, primary, branches?.traces, { primaryIsPrefix: Boolean(branches),
    searchIncomplete: Boolean(branches?.summary.pending || branches?.summary.blocked),
    interruptionPts: interruption?.pts, alternativeInterruptionPts: branches?.interruptionPts });
  const outReplay = values['out-replay'];
  if (outReplay && !interruption && status !== 'blocked') {
    await writeFile(outReplay, JSON.stringify(battle.exportReplay(), null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  }
  printReport({
    primaryEstimates: damageEstimates(battle.history()),
    scenario, ruleVersion: definition.version, sources: video, status, diagnostic, nextWindow: window, mode,
    inputCoverage: values.replay ? 'replay' : operations.coverage, interruption, steered, branches: branches?.summary, ...report,
  }, values);
  if (witnessReplays) {
    if (!interruption && status !== 'blocked' && report.witnesses.includes(0)) witnessReplays.set(0, battle.exportReplay());
    const index = report.witnesses.find(id => witnessReplays.has(id));
    if (index === undefined) throw new Error('没有可导出的联合见证回放');
    await writeFile(values['out-witness'], JSON.stringify(witnessReplays.get(index), null, 2) + '\n', { encoding: 'utf8', flag: 'wx' });
  }
}

function reportUnavailable(scenario, sources, observations, diagnostic, values) {
  const known = observations.flatMap(item => item.observations).filter(metric => metric.comparison.kind !== 'unknown').length;
  const total = observations.reduce((count, item) => count + item.observations.length, 0);
  return printReport({
    scenario, sources, status: 'unavailable', diagnostic,
    counts: { matched: 0, mismatched: 0, compatibleRandomBranch: 0, localRandomMatch: 0, insufficientEvidence: total - known, unsupportedMetric: known, unaligned: 0 },
    results: observations.flatMap(item => item.observations.map(metric => ({
      id: item.id, evidence: item.evidence, anchor: item.anchor, ...metric,
      outcome: metric.comparison.kind === 'unknown' ? 'insufficientEvidence' : 'unsupportedMetric',
      reason: metric.comparison.kind === 'unknown' ? metric.comparison.reason : diagnostic,
    }))),
  }, values);
}

function printReport(report, { json, strict }) {
  if (json) console.log(JSON.stringify(report, null, 2));
  else {
    const { counts, diagnostic, firstDivergence, interruption, nextWindow, sources, steered } = report;
    const [numerator, denominator] = sources.timeBase;
    console.log(`${report.scenario} · ${report.status}${report.mode ? ` · ${report.mode}` : ''}${report.ruleVersion ? ` · ${report.ruleVersion}` : ''}`);
    for (const estimate of report.primaryEstimates ?? []) console.log('主路径 · ' + estimate);
    if (diagnostic) console.log(diagnostic);
    console.log(`一致 ${counts.matched} · 不一致 ${counts.mismatched} · 前缀相容 ${counts.compatibleRandomBranch} · 仅单项随机相容 ${counts.localRandomMatch} · 证据不足 ${counts.insufficientEvidence} · 未支持 ${counts.unsupportedMetric} · 无法对齐 ${counts.unaligned}`);
    for (const result of report.results) {
      const { id, evidence, metric, entity, outcome, trace, actual, reason } = result;
      const time = ((evidence.pts - sources.firstPts) * numerator / denominator).toFixed(5);
      const subject = entity === undefined ? metric : `${metric}/${entity}`;
      const location = trace === undefined ? '' : ` · trace ${trace}`;
      const details = actual === undefined ? reason ?? '' : `实算 ${JSON.stringify(actual)}`;
      console.log(`${id} · ${time} s · ${subject} · ${outcome}${location} · ${details}`);
    }
    if (firstDivergence) {
      console.log(`首个已对齐差异 ${firstDivergence.id} · ${firstDivergence.metric} · trace ${firstDivergence.trace} · PTS ${firstDivergence.evidence.pts}`);
    }
    if (interruption) console.log(`操作推进暂停于 ${interruption.id} · ${interruption.reason}`);
    for (const entry of steered ?? []) {
      console.log(`按录像指定敌方技能 ${entry.actor} · ${entry.selected} · PTS ${entry.pts} · 默认选项 ${entry.aiOptions.join('、')}`);
    }
    if (report.joint) console.log(`联合验证 · ${report.joint} · 共同候选 ${report.witnesses.length}`);
    if (report.branches) {
      const { explored, completed, pending, blocked, incompatibleOperations, steered: branchSteering, interruptions } = report.branches;
      console.log(`随机分支 · 执行选择 ${explored} · 完成 ${completed} · 待查 ${pending} · 阻塞 ${blocked} · 后续操作不相容 ${incompatibleOperations}`);
      for (const entry of branchSteering) {
        console.log(`分支按录像指定敌方技能 ${entry.actor} · ${entry.selected} · PTS ${entry.pts} · 默认选项 ${entry.aiOptions.join('、')}`);
      }
      for (const entry of interruptions) console.log(`分支推进暂停于 ${entry.id} · ${entry.reason}`);
    }
    if (nextWindow) console.log(`下一输入窗口 ${nextWindow.kind} · ${nextWindow.label}`);
  }
  process.exitCode = verificationExitCode(report, strict);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
