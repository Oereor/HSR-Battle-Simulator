import type { BattleSession } from './assemble.js';
import { windowControl } from './input-control.js';
import { formatBattleNumber } from './presentation.js';
import type { BattleDamageTrace, ExecutionContext, Fact, InputWindow, TraceEntry } from './types.js';

function describeWindow(window: InputWindow | undefined, context: ExecutionContext, actor: string, skill: string,
  recent: Fact | undefined, target: (id: string) => string): string {
  if (window?.kind === 'postAction') return actor + ' 行动结束窗口';
  if (window?.kind === 'skill' || window?.kind === 'enemy') return actor + ' 的技能选择窗口';
  if (window?.kind === 'target') {
    return window.origin === 'chainTarget' ? actor + ' 的「' + window.label + '」窗口' : actor + ' 的「' + window.label + '」选目标窗口';
  }
  if (!context.action) return '下次行动开始前';
  if (!context.frame) return actor + ' 行动结算后';
  if (recent?.kind === 'skillEnded') return actor + ' 的「' + skill + '」结束后';
  if (recent?.kind === 'damage' && recent.target) return actor + ' 的「' + skill + '」命中' + target(recent.target) + '后';
  if (recent?.kind === 'healed' && recent.target) {
    const healer = target(recent.actor ?? actor);
    const cast = healer === actor ? actor + ' 的「' + skill + '」' : actor + ' 的「' + skill + '」触发' + healer;
    return cast + '治疗' + target(recent.target) + '后';
  }
  if (recent?.kind === 'skillStarted') return actor + ' 的「' + skill + '」开始后';
  return actor + ' 的「' + skill + '」结算中（步骤 ' + (context.position ?? 0) + '）';
}

/** Read the same inputs and settled facts that are rechecked when the Portable Replay is rebuilt. */
export function formatOperationAxis(session: BattleSession): string {
  const { runtime } = session;
  const { inputs, opening } = runtime.exportReplay();
  const trace = runtime.history();
  const entities = new Map(runtime.snapshot().entities.map(({ definition }) => [definition.id, definition]));
  const profiles = new Map(session.definition.profiles.map(profile => [profile.id, profile]));
  const name = (id: string | undefined) => {
    if (!id) return '当前行动';
    const entity = entities.get(id);
    if (!entity) return id;
    const duplicates = [...entities.values()].filter(other => other.team === entity.team && other.name === entity.name);
    if (duplicates.length <= 1) return entity.name;
    if (entity.summoner && entity.team === 'ally') return entity.name + '（第' + (duplicates.indexOf(entity) + 1) + '代）';
    return entity.name + '（' + entity.slot + '号位）';
  };
  const skillName = (actor: string | undefined, skill: string | undefined) => {
    const profile = actor ? entities.get(actor)?.profile : undefined;
    return (profile ? profiles.get(profile)?.skills.find(item => item.id === skill)?.name : undefined) ?? skill ?? '当前技能';
  };
  const windows = new Map<string, InputWindow>();
  const recentByAction = new Map<string, Fact>();
  const requests = new Map<string, string>();
  const manualCasts = new Set<string>();
  const settledPrimaryTargets = new Map<string, Set<string>>();
  const skillKey = (action: string, actor: string, label: string) => JSON.stringify([action, actor, label]);
  for (const entry of trace) {
    if (entry.kind !== 'damage' || !entry.context.action) continue;
    const damage = entry.detail as BattleDamageTrace;
    const primary = damage.attackPresentation?.primary;
    if (!primary) continue;
    const key = skillKey(entry.context.action, damage.actor, entry.label);
    const targets = settledPrimaryTargets.get(key) ?? new Set();
    targets.add(primary);
    settledPrimaryTargets.set(key, targets);
  }
  const lines = ['开战前'];
  for (const use of opening?.techniques ?? []) {
    lines.push('- ' + name(use.actor) + '使用秘技' + (use.target ? ' → ' + name(use.target) : ''));
  }
  const initiation = opening?.initiation;
  lines.push('- ' + (!initiation || initiation.kind === 'entry' ? '直接进战' :
    name(initiation.actor) + (initiation.kind === 'attack' ? '以场景攻击开战' : '以最后一次秘技开战')));
  lines.push('', '第 1 波');

  let inputIndex = 0;
  let step = 0;
  let wave = 1;
  const operation = (av: number, description: string) => {
    lines.push(++step + '. ' + description + '（AV ' + formatBattleNumber(av) + '）');
  };
  const emitInputs = (position: number, av: number) => {
    while (inputIndex < inputs.length && inputs[inputIndex]!.trace === position) {
      const input = inputs[inputIndex++]!;
      const { context } = input;
      const window = input.window ? windows.get(input.window.id) : undefined;
      const actor = window?.actor ?? context.actor;
      const recent = context.action ? recentByAction.get(context.action) : undefined;
      const request = context.request && requests.get(context.request);
      const currentSkill = context.skill || recent?.skill ? skillName(actor, context.skill ?? recent?.skill)
        : request || '当前技能';
      const where = describeWindow(window, context, name(actor), currentSkill, recent, name);
      if (input.kind === 'ultimate') {
        operation(av, '在' + where + '排入' + name(input.actor) + '的终结技「' + skillName(input.actor, input.skill) + '」');
        continue;
      }
      if (input.kind === 'continue') {
        operation(av, '在' + where + '选择继续结算');
        continue;
      }
      if (!window || !actor || windowControl(window, entities.get(actor)) !== 'player') continue;
      const selected = window.options.find(option => option.id === input.selected);
      if (window.kind === 'skill') {
        if (context.action) manualCasts.add(JSON.stringify([context.action, actor, input.selected]));
        operation(av, name(actor) + '选择「' + (selected?.label ?? skillName(actor, input.selected)) + '」');
      } else if (window.kind === 'target') {
        if (context.action && context.skill) manualCasts.add(JSON.stringify([context.action, actor, context.skill]));
        const target = entities.has(input.selected) ? name(input.selected) : selected?.label ?? input.selected;
        operation(av, '在' + where + '选择' + (entities.has(input.selected) ? '目标 → ' + target : '「' + target + '」'));
      }
    }
  };

  const observe = (entry: TraceEntry) => {
    if (entry.kind === 'requestStarted') requests.set(entry.cause, entry.label);
    if (entry.kind === 'window') windows.set(entry.cause, entry.detail as InputWindow);
    if (entry.kind === 'choice' || entry.kind === 'continue' || entry.kind === 'windowSuspended') windows.delete(entry.cause);
    if (entry.kind !== 'event') return;
    const fact = entry.detail as Fact;
    if (entry.context.action && (fact.kind === 'skillStarted' || fact.kind === 'skillEnded' || fact.kind === 'damage' || fact.kind === 'healed'))
      recentByAction.set(entry.context.action, fact);
    if (fact.kind === 'waveStarted' && fact.amount && fact.amount > wave) {
      wave = fact.amount;
      lines.push('', '第 ' + wave + ' 波');
    }
    if (fact.kind !== 'skillStarted' || !fact.actor || !fact.skill) return;
    const manual = manualCasts.has(JSON.stringify([entry.context.action, fact.actor, fact.skill]));
    const label = fact.skillName ?? skillName(fact.actor, fact.skill);
    const who = name(fact.actor) + ' · 「' + label + '」';
    const settled = entry.context.action && settledPrimaryTargets.get(skillKey(entry.context.action, fact.actor, label));
    const primary = fact.target ?? (settled && settled.size === 1 ? [...settled][0] : undefined);
    const target = primary ? ' → ' + name(primary) : '';
    if (manual && !fact.target) lines.push('   结算｜' + who + '，无主目标');
    if (!manual) lines.push('   ' + (fact.category === 'ultimate' && entities.get(fact.actor)?.team === 'ally' ? '终结技执行' : '自动行动') +
      '｜' + who + target);
  };
  emitInputs(0, 0);
  for (const entry of trace) {
    observe(entry);
    emitInputs(entry.sequence, entry.av);
  }
  const result = runtime.nodeResult();
  lines.push('', (result.status === 'won' ? '完整胜利' : '战斗结果：' + result.status) + ' · 第 ' +
    result.cycle + ' 轮 · 累计 AV ' + formatBattleNumber(result.actionValue));
  return lines.join('\n') + '\n';
}
