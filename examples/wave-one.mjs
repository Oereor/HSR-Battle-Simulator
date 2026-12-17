import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { BattleRuntime, definitionForReplay, createScenarioDefinition, createWaveOneDefinition } from '../dist/headless/index.js';
import { damageEstimates, formatBattleNumber as format, formatBattleToughness as displayToughness, summarizeAttackDamage } from '../dist/headless/battle/presentation.js';

const { values } = parseArgs({
  options: {
    auto: { type: 'boolean' },
    scenario: { type: 'string' },
    observed: { type: 'boolean' },
    seed: { type: 'string', default: '1' },
    load: { type: 'string' },
    out: { type: 'string' },
    help: { type: 'boolean' },
  },
});
if (values.help) {
  console.log('用法：node examples/wave-one.mjs [--scenario archer-moc|remembrance-moc|break-moc|acheron-moc|elation-moc] [--auto | --observed]');
  console.log('选项：--seed 1 --load replay.json --out replay.json');
  console.log('交互命令：:step 单步，:next 推进，:ult 终结技，:q 退出。');
} else {
  await main();
}

async function main() {
  if (values.auto && values.observed) throw new Error('观测模式需使用交互输入');
  const load = values.load && JSON.parse(await readFile(values.load, 'utf8'));
  if (values.load !== undefined && (!load || typeof load !== 'object' || Array.isArray(load))) throw new Error('无效回放');
  const definition = load ? definitionForReplay(load.battle ?? load)
    : values.scenario ? createScenarioDefinition(values.scenario) : createWaveOneDefinition();
  if (values.scenario && definition.scenarioKey !== values.scenario) throw new Error('回放场景不匹配');
  const battle = load
    ? BattleRuntime.replay(definition, load.battle ?? load)
    : new BattleRuntime(definition, { mode: values.observed ? 'observed' : 'seeded', seed: Number(values.seed) });
  const input = values.auto ? undefined : createInterface({ input: process.stdin, output: process.stdout });
  const initialHistory = battle.history();
  let lastTrace = initialHistory.length;
  try {
    if (values.auto) {
      if (values.scenario === 'break-moc' || values.scenario === 'acheron-moc') {
        const { play } = await import(`../scenarios/${values.scenario}/functional.mjs`);
        play(battle);
      } else for (let decisions = 0; decisions < 2000; decisions++) {
        const ultimate = battle.ultimateOptions()[0];
        if (ultimate) battle.queueUltimate(ultimate.actor, ultimate.skill, battle.snapshot().window?.id);
        const snapshot = battle.snapshot();
        if (snapshot.window) {
          const choice = choose(battle, snapshot);
          battle.submit(snapshot.window.id, choice);
          continue;
        }
        if (snapshot.status !== 'running') break;
        battle.advance();
      }
      const snapshot = battle.snapshot();
      displayAttacks(battle.history(), snapshot);
      display(snapshot);
      if (!['waveCleared', 'scenarioCompleted', 'victory'].includes(snapshot.status)) process.exitCode = 1;
    } else {
      const snapshot = battle.snapshot();
      displayAttacks(initialHistory, snapshot);
      display(snapshot);
      for (;;) {
        const answer = (await input.question('检查点或选项编号 > ')).trim();
        if (answer === ':q') break;
        try {
          const window = battle.snapshot().window;
          if (answer === ':step') battle.step();
          else if (answer === ':next' || !answer && !window) battle.advance();
          else if (answer === ':ult') await queueUltimate(battle, input);
          else if (window) {
            const option = window.options[Number(answer) - 1];
            if (!option) throw new Error('该窗口没有此选项');
            battle.submit(window.id, option.id);
            battle.advance();
          } else console.log('请输入 :next、:step、:ult 或 :q。');
        } catch (error) {
          console.log(error instanceof Error ? error.message : String(error));
        }
        const history = battle.history();
        for (const { sequence, av, kind, label } of history.slice(lastTrace))
          console.log(`#${sequence} · AV ${format(av)} · ${kind} · ${label}`);
        const snapshot = battle.snapshot();
        displayAttacks(history, snapshot, lastTrace);
        lastTrace = history.length;
        display(snapshot);
        if (!['running', 'waiting'].includes(snapshot.status)) break;
      }
    }
  } finally {
    input?.close();
    if (values.out) await writeFile(values.out, `${JSON.stringify(battle.exportReplay(), null, 2)}\n`, { flag: 'wx' });
  }
}

async function queueUltimate(battle, input) {
  const choices = battle.ultimateOptions();
  if (choices.length === 0) throw new Error('当前没有可排入的终结技');
  list(choices);
  const verb = battle.snapshot().window?.ultimate === 'interrupt' ? '插入' : '排入';
  const chosen = choices[Number(await input.question(`${verb}终结技编号 > `)) - 1];
  if (!chosen) throw new Error('终结技选项无效');
  battle.queueUltimate(chosen.actor, chosen.skill, battle.snapshot().window?.id);
}

function list(options) {
  options.forEach(({ label }, index) => console.log(` ${index + 1}. ${label}`));
}

function displayAttacks(history, snapshot, after = 0) {
  for (const estimate of damageEstimates(history, after)) console.log(estimate);
  const name = (id) => snapshot.entities.find(({ definition }) => definition.id === id)?.definition.name ?? id;
  for (const attack of summarizeAttackDamage(history)) {
    if (attack.lastSequence <= after) continue;
    const pending = snapshot.frames.some(({ id }) => id === attack.id) ? '（结算中）' : '';
    console.log(`#${attack.firstSequence} · ${name(attack.actor)} · ${attack.label}${pending} · 总伤害 ${format(attack.total)}`);
    const targets = [...attack.targets].map(([id, damage]) => ({ id, label: name(id), damage }));
    for (const { id, label, damage } of targets) {
      const duplicate = targets.some((entry) => entry.id !== id && entry.label === label);
      console.log(`  ${duplicate ? `${label} · ${id}` : label} · 伤害 ${format(damage)}`);
    }
  }
}

function display({ status, av, cycle, wave, phase, points, pointLimit, entities, window, diagnostic, requests }) {
  console.log(`\n${status} · 第 ${wave ?? 1} 波${phase ? ` · 阶段 ${phase}` : ''} · 轮次 ${format(cycle)} · AV ${format(av)} · 战技点 ${format(points)}/${format(pointLimit)}`);
  for (const entity of entities) {
    const { name, energyMax, team, toughness } = entity.definition;
    const energy = energyMax ? ` · 能量 ${format(entity.energy)}/${format(energyMax)}` : '';
    const stance = toughness ? ` · 韧性 ${displayToughness(entity.toughness)}/${displayToughness(toughness)}` : '';
    const layer = entity.extraToughness;
    const extra = layer ? ` · 虚拟韧性 ${displayToughness(layer.remaining)}/${displayToughness(layer.maximum)}` : '';
    const side = { ally: '我方', enemy: '敌方', neutral: '场地' }[team];
    console.log(`${side} ${name} · HP ${format(entity.hp)}/${format(entity.maxHp)}${energy}${stance}${extra}`);
  }
  for (const request of requests) console.log(`${request.label} · ${request.stage} · ${request.id}`);
  if (diagnostic) console.log(diagnostic);
  if (window) {
    console.log(window.label);
    list(window.options);
  }
}

function choose(battle, snapshot) {
  const { window, entities, points } = snapshot;
  const available = new Set(window.options.map(({ id }) => id));
  if (window.kind === 'skill') {
    if (window.actor === 'hyacine' && points >= 2 && available.has('skill')) {
      const icaPresent = entities.some((entity) => entity.definition.profile === 'ica' && entity.hp > 0);
      const needsHeal = entities.some((entity) => entity.definition.team === 'ally' && entity.hp / entity.maxHp < 0.72);
      if (!icaPresent || needsHeal) return 'skill';
    }
    if (window.actor === 'archer' && points >= 2 && available.has('skill')) return 'skill';
    if (window.actor === 'sparkle' && points >= 3 && available.has('skill')) return 'skill';
    if (window.actor === 'cerydra' && points >= 4 && available.has('skill')) return 'skill';
    if (window.actor === 'castorice' && available.has('enhancedSkill')) return 'enhancedSkill';
    if (['castorice', 'evernight', 'cyrene'].includes(window.actor) && points >= 2 && available.has('skill')) return 'skill';
    if (window.actor?.startsWith('netherwing:') && available.has('skill')) return 'skill';
    if (available.has('basic')) return 'basic';
  }
  if (window.kind === 'target') {
    for (const desired of window.actor === 'sparkle' || window.actor === 'cerydra'
      ? ['archer', 'griffin'] : ['griffin', 'unicorn'])
      if (available.has(desired)) return desired;
  }
  switch (window.kind) {
    case 'postAction': return 'continue';
    case 'avTie': return window.options.map(({ id }) => id).sort()[0];
    case 'skill':
    case 'enemy':
    case 'target': return window.options[0].id;
    case 'decision': throw new Error('观测随机结果需由交互输入或回放提供');
  }
}
