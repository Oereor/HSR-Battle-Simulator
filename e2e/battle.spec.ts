import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { BattleRuntime, definitionForReplay, type BattleReplay, type BattleSnapshot } from '../src/index.js';
import { test, expect, type Page } from '@playwright/test';

async function picture(page: Page, name: string) {
  await page.evaluate(async () => { await Promise.all([...document.images].filter(img => img.offsetWidth).map(img => img.decode())); });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  if (process.env.UI_SCREENSHOTS) await page.screenshot({
    path: process.env.UI_SCREENSHOTS + '/' + name + '.png',
    fullPage: name.startsWith('config') || name === 'width-390' || name === 'remembrance',
  });
}

test('navigation, keyboard inspection and legal input', { tag: '@smoke' }, async ({page}) => {

  await page.goto('/#research');
  await expect(page.locator('.sim')).toBeVisible();
  await picture(page,'config-archer');
  await page.getByRole('button',{name:'开始战斗'}).click();
  await picture(page,'opening');
  await page.getByText('推进到输入',{exact:false}).click();
  await picture(page,'archer');
  await page.locator('.squad [data-entity=archer] .info').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await picture(page,'character');
  await page.getByText('完整属性',{exact:true}).click();
  await page.locator('[data-stat=atk] > summary').click();
  await picture(page,'attributes');
  await page.keyboard.press('Escape');
  await page.locator('[data-option="402301001"]').click();
  await expect(page.locator('.squad .target')).toHaveCount(4);
  await page.locator('.squad [data-entity=sparkle] .battle-unit').click();
  await page.locator('[data-option="402301002"]').click();
  await expect(page.locator('.enemy-field .combatant')).toHaveCount(5);
  for (const art of await page.locator('.enemy-field .artwork').all()) {
    expect((await art.boundingBox())!.width).toBeGreaterThan(130);
  }
  await picture(page,'formation');
  await page.getByRole('link',{name:/单次伤害验证/}).click();
  await expect(page.locator('#final-damage')).toHaveText('6,480');
  await page.getByRole('link',{name:'战斗模拟器'}).click();
  await expect(page.getByRole('heading',{name:'战斗配置',exact:true})).toBeVisible();
});

test.beforeEach(({page}) => {
  page.on('pageerror', error => { throw error; });
  page.setDefaultTimeout(7000);
});

function reference(scenario: string) {
  const file = test.info().outputPath('expected.json');
  execFileSync(process.execPath, ['examples/wave-one.mjs','--scenario',scenario,'--auto','--out',file]);
  return JSON.parse(readFileSync(file,'utf8')) as BattleReplay;
}

async function exported(page: Page) {
  if (!await page.getByLabel('回放 JSON').isVisible()) await page.locator('[data-tab=replay]').click();
  await page.getByRole('button',{name:'生成回放'}).click();
  return JSON.parse(await page.getByLabel('回放 JSON').inputValue()).battle;
}

for (const scenario of ['archer-moc','break-moc']) {
  test(scenario + ' · play the entire headless path via live controls', async ({page}) => {
    const expected = reference(scenario);
    await page.goto('/#research');
    await page.getByLabel('场景',{exact:true}).selectOption(scenario);
    if (scenario === 'break-moc') await page.getByRole('button',{name:'无秘技'}).click();
    await page.getByRole('button',{name:'开始战斗'}).click();
    await page.getByText('推进到输入',{exact:false}).click();
    if (scenario === 'break-moc') {
      await expect(page.locator('.virtual')).not.toHaveCount(0);
      await picture(page,'break');
      await page.locator('.squad [data-entity=firefly] .info').click();
      await expect(page.getByRole('dialog')).toContainText('γ模组-过载核心');
      await page.getByText('又一场葬礼',{exact:true}).first().scrollIntoViewIfNeeded();
      await picture(page,'effects');
      await page.keyboard.press('Escape');
      await page.locator('.enemy-field [data-entity=black-griffin] .info').click();
      await expect(page.getByRole('dialog')).toContainText('虚拟韧性');
      await picture(page,'enemy');
      await page.keyboard.press('Escape');
    }
    for (const [index,input] of expected.inputs.entries()) {
      if (scenario === 'archer-moc' && index === 9) {
        await expect(page.locator('[data-option=end]')).toBeEnabled();
        await expect(page.locator('.enemy-field .target')).toHaveCount(5);
        await picture(page,'chain');
      }
      if (scenario === 'archer-moc' && index === 18) {
        await expect(page.locator('.squad .servant')).toHaveCount(1);
        await expect(page.locator('.servant .energy')).toHaveCount(0);
      }
      if (scenario === 'break-moc' && index === 11) {
        await expect(page.locator('[data-option=enhancedSkill]')).toBeEnabled();
        await expect(page.locator('.rail')).toContainText('完全燃烧倒计时');
        await expect(page.locator('.implant')).not.toHaveCount(0);
        await picture(page,'combustion');
        await page.locator('.enemy-field [data-entity=black-griffin] .info').click();
        await expect(page.getByRole('dialog')).toContainText('虚拟韧性');
        await picture(page,'enemy-effects');
        await page.keyboard.press('Escape');
      }
      if (scenario === 'break-moc' && index === 44) {
        await expect(page.locator('.counters')).toContainText('第 2 波');
        await expect(page.locator('.enemy-field [data-entity=sam]')).toBeVisible();
        await picture(page,'wave-two');
      }
      const selector = input.kind === 'ultimate' ? `[data-ultimate="${input.actor}"]` : `[data-option="${input.selected}"]`;
      await page.locator(selector).click();
    }
    await expect(page.locator('.battle-input')).toContainText(scenario === 'break-moc' ? '战斗胜利' : '当前波已清除');
    expect(await exported(page)).toEqual(expected);
    if (scenario === 'archer-moc') {
      await page.locator('[data-tab=history]').click();
      await page.locator('.battle-row-action').filter({hasText:'伪'}).first().click();
      await expect(page.locator('.past')).toContainText('历史回看');
      await page.locator('.dock').scrollIntoViewIfNeeded();
      await picture(page,'history');
      await page.locator('.damage-link').click();
      const attacks = page.locator('.battle-attack-damage select');
      // Five paid uses plus the copied attack are separate attack records.
      const shots = attacks.locator('option').filter({hasText:'螺旋剑'});
      await expect(shots).toHaveCount(6);
      await attacks.selectOption((await shots.first().getAttribute('value'))!);
      await page.locator('.dock').scrollIntoViewIfNeeded();
      await picture(page,'damage');
      await page.locator('.battle-attack-damage button').first().click();
      await expect(page.locator('.battle-trace-detail')).toBeVisible();
      await page.locator('.dock').scrollIntoViewIfNeeded();
      await picture(page,'trace');
    }
  });
}

test('acheron-moc · recorded opening, live choices, domain, summons and replay', async ({page}) => {
  test.setTimeout(180_000);
  const expected = reference('acheron-moc');
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption('acheron-moc');
  await expect(page.locator('article.active strong')).toHaveText(['灵砂', '花火', '黄泉']);
  await picture(page,'config-acheron');
  await page.getByRole('button',{name:'开始战斗'}).click();
  await page.getByRole('button',{name:/推进到输入/}).click();
  const ally = (id: string) => page.locator(`.squad [data-entity="${id}"]`);
  const rabbit = page.locator('.squad [data-entity^="fuyuan:"]');
  await expect(ally('acheron')).toContainText('残梦');
  await expect(ally('acheron')).toContainText('四相断我');
  await expect(ally('acheron').locator('.energy')).toHaveCount(0);
  await expect(ally('mortenax-blade')).toContainText('溢出能量');
  await expect(rabbit).toContainText('浮元行动次数');
  await expect(rabbit.locator('.ally-hp')).toHaveCount(0);
  await expect(page.locator('.enemy-field')).toContainText('集真赤');
  await picture(page,'acheron-first-wave');
  await rabbit.locator('.info').click();
  await expect(page.getByRole('dialog')).toContainText('召唤者 · 灵砂');
  await page.keyboard.press('Escape');
  let sawDomain = false;
  let sawBoss = false;
  for (const input of expected.inputs) {
    if (!sawDomain && await page.locator('.rail [data-entity^="mortenax-blade/countdown/"]').count()) {
      await expect(page.locator('[data-ultimate="mortenax-blade"]')).toHaveCount(0);
      await ally('mortenax-blade').locator('.info').click();
      await expect(page.getByRole('dialog')).toContainText('无量忿怒');
      await expect(page.getByRole('dialog')).toContainText('万淬心');
      await picture(page,'acheron-domain');
      await page.keyboard.press('Escape');
      sawDomain = true;
    }
    if (!sawBoss && await page.locator('.enemy-field [data-entity="nikadory"]').count()) {
      await expect(page.locator('.counters')).toContainText('第 2 波');
      await picture(page,'acheron-second-wave');
      sawBoss = true;
    }
    await page.locator(input.kind === 'ultimate' ? `[data-ultimate="${input.actor}"]` : `[data-option="${input.selected}"]`).click();
  }
  expect(sawDomain && sawBoss).toBe(true);
  await expect(page.locator('.battle-input')).toContainText('战斗胜利');
  expect(await exported(page)).toEqual(expected);
});

test.describe('remembrance lifecycle and long replay', () => {
  let replay: BattleReplay;
  let model: BattleRuntime;
  test.beforeAll(() => {
    replay = reference('remembrance-moc');
    model = BattleRuntime.replay(definitionForReplay(replay), replay);
  });

test('four generations, separate HP, shared energy and historical input isolation', async ({page}) => {
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption('remembrance-moc');
  await page.getByRole('button',{name:'开始战斗'}).click();
  await page.getByText('推进到输入',{exact:false}).click();
  await expect(page.locator('.squad [data-entity="evernight:evey:1"]')).toHaveCount(1);
  const generationTwo = page.locator('.squad [data-entity="evernight:evey:2"]');
  const auto = page.locator('.controls .auto input');
  let index = 0;
  // The corrected summon/adjustment ordering can move this lifecycle point.
  // Stop at the observable second-generation state instead of assuming a
  // fixed number of decisions reaches it.
  while (index < replay.inputs.length && await generationTwo.count() === 0) {
    const input = replay.inputs[index]!;
    const next = replay.inputs[index + 1];
    if (next && !next.window) await auto.uncheck();
    await page.locator(input.kind === 'ultimate' ? `[data-ultimate="${input.actor}"]` : `[data-option="${input.selected}"]`).click();
    if (!input.window) {
      await page.getByRole('button',{name:/推进到输入/}).click();
      await auto.check();
    }
    index++;
  }
  await expect(page.locator('.squad [data-entity="evernight:evey:1"]')).toHaveCount(0);
  await expect(generationTwo).toHaveCount(1);
  // The CLI also queues ultimates between windows. Stop auto advance
  // before those submissions to expose the same execution boundary.
  for (const [inputIndex, input] of replay.inputs.entries()) {
    if (inputIndex < index) continue;
    const next = replay.inputs[inputIndex + 1];
    if (next && !next.window) await auto.uncheck();
    await page.locator(input.kind === 'ultimate' ? `[data-ultimate="${input.actor}"]` : `[data-option="${input.selected}"]`).click();
    if (!input.window) {
      await page.getByRole('button',{name:/推进到输入/}).click();
      await auto.check();
    }
  }
  await expect(page.locator('.battle-input')).toContainText('已到达场景验收终点');
  expect(await exported(page)).toEqual(replay);
});

test('long replay import, progress, cancellation and historical state isolation', async ({page}) => {
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption('archer-moc');
  await page.getByRole('button',{name:'开始战斗'}).click();
  if (!(await page.getByLabel('回放 JSON').isVisible())) await page.locator('[data-tab=replay]').click();
  await page.getByLabel('回放 JSON').fill(JSON.stringify(replay));
  await page.evaluate(() => {
    const state = { started: performance.now(), last: performance.now(), maxGap: 0, runs: 0, timer: 0 };
    state.timer = window.setInterval(() => {
      const now = performance.now(); state.maxGap = Math.max(state.maxGap, now - state.last); state.last = now; state.runs++;
    }, 5);
    Object.assign(window, { phase4Measurement: state });
  });
  await page.getByRole('button',{name:'读取回放'}).click();
  await expect(page.locator('.playback [role=status]')).toHaveCount(0, {timeout:60_000});
  const timing = await page.evaluate(async () => {
    const state = (window as typeof window & { phase4Measurement: { started: number; last: number; maxGap: number; runs: number; timer: number } }).phase4Measurement;
    const completed = performance.now();
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    clearInterval(state.timer);
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return { importThroughAssertionMs: completed - state.started, afterTwoFramesMs: performance.now() - completed,
      heartbeatRuns: state.runs, maxHeartbeatGapMs: state.maxGap, heapUsedMiB: memory ? memory.usedJSHeapSize / 1024 / 1024 : undefined };
  });
  await expect(page.locator('.brand')).toContainText('遐蝶队伍');
  await expect(page.locator('.counters')).toContainText('第 2 阶段');
  await page.getByRole('button', { name: '上一观察节点', exact: true }).click();
  const nodes = await page.getByRole('combobox', { name: '观察节点', exact: true }).getByRole('option').count();
  expect(nodes).toBeGreaterThan(0);
  await page.locator('.past').getByRole('button', { name: '返回实时', exact: true }).click();
  const measurement = { ...timing, nodes };
  await test.info().attach('phase4-browser-replay-metrics', { body: JSON.stringify(measurement, null, 2), contentType: 'application/json' });
  console.log('PHASE4_BROWSER_METRICS ' + JSON.stringify(measurement));
  expect(measurement.heartbeatRuns).toBeGreaterThan(0);
  await page.locator('[data-tab=history]').click();
  const checkpoint = page.getByLabel('历史检查点',{exact:true});
  // Select observable states in the current replay. Request/trace IDs change with rule revisions.
  const windows = model.inspectionCheckpoints().filter(cp => cp.boundary === 'input');
  function checkpointFor(matches: (snapshot: BattleSnapshot) => boolean) {
    const found = windows.find(cp => matches(model.checkpoint(cp.id)!.snapshot));
    if (!found) throw new Error('Missing historical combat state in remembrance replay');
    return found.id;
  }
  await checkpoint.selectOption(checkpointFor(({ entities }) =>
    entities.filter(e => e.definition.team === 'ally' && !e.departed && e.hp > 0 && !e.definition.battleEvent).length === 8));
  await page.locator('[data-tab=history]').click();
  await page.evaluate(() => scrollTo(0,0));
  await expect(page.locator('.squad .combatant')).toHaveCount(8);
  await expect(page.locator('.servant .ally-hp')).toHaveCount(4);
  await expect(page.locator('.servant .energy,.target')).toHaveCount(0);
  await expect(page.locator('.controls button[data-option]:enabled')).toHaveCount(0);
  await picture(page,'remembrance');
  await page.locator('[data-entity="demiurge:1"] .info').click();
  await expect(page.getByRole('dialog')).toContainText('普通能量归属');
  await picture(page,'servant');
  await page.keyboard.press('Escape');
  await page.locator('[data-tab=history]').click();
  await checkpoint.selectOption(checkpointFor(({ entities }) =>
    entities.some(e => e.definition.id === 'evernight:evey:2' && e.hp > 0 && !e.departed)));
  await expect(page.locator('.squad [data-entity="evernight:evey:2"]')).toHaveCount(1);
  await expect(page.locator('.squad [data-entity="evernight:evey:4"]')).toHaveCount(0);
  await checkpoint.selectOption(checkpointFor(({ entities }) =>
    entities.some(e => e.definition.team === 'enemy' && e.toughnessLocked && e.hp > 0 && !e.departed)));
  await expect(page.locator('.enemy-field')).toContainText('韧性锁定');
  await page.locator('.past').getByRole('button',{name:'返回实时',exact:true}).click();
  expect(await exported(page)).toEqual(replay);
  await page.getByRole('button',{name:'读取回放'}).click();
  await expect(page.locator('.playback [role=status]')).toBeVisible();
  await page.locator('.playback').getByRole('button', { name: '取消重建', exact: true }).click();
  await expect(page.locator('.playback [role=status]')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('取消');
  expect(await exported(page)).toEqual(replay);
});
});

test('desktop and narrow viewport layouts', { tag: '@smoke' }, async ({page}) => {
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption('break-moc');
  await page.getByRole('button',{name:'无秘技'}).click();
  await page.getByRole('button',{name:'开始战斗'}).click();
  await page.getByText('推进到输入',{exact:false}).click();
  for (const [width,height] of [[1920,1080],[1280,720],[820,960],[390,844]] as const) {
    await page.setViewportSize({width,height});
    await picture(page,'width-' + width);
    await expect(page.locator('[data-option=skill]')).toBeVisible();
  }
  await page.locator('[data-option=skill]').click();
  await expect(page.locator('.enemy-field .target')).toHaveCount(2);
});

test('observation mode, explicit steps, historical anchor and rejected replay', { tag: '@smoke' }, async ({page}) => {
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption('remembrance-moc');
  await page.getByLabel('决策模式').selectOption('observed');
  await page.getByLabel('种子',{exact:true}).fill('35');
  await page.getByRole('button',{name:'开始战斗'}).click();
  await page.getByRole('button',{name:'战斗设置'}).click();
  await page.getByLabel('提交后推进到下一输入').uncheck();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:/单步/}).click();
  await page.getByRole('button',{name:/推进到输入/}).click();
  await expect(page.locator('.choices button')).toHaveCount(2);
  await page.locator('[data-tab=history]').click();
  await page.getByLabel('历史检查点',{exact:true}).selectOption('checkpoint:system:opening');
  await page.locator('[data-tab=observations]').click();
  await page.getByLabel('游戏读数').fill('1');
  await page.getByRole('button',{name:'登记读数'}).click();
  await expect(page.locator('.battle-evidence')).toContainText('首次记录差异');
  await page.locator('.battle-evidence td button').click();
  await expect(page.locator('.battle-trace-detail')).toBeVisible();
  await expect(page.locator('.choices button:enabled')).toHaveCount(0);
  await page.locator('.past').getByRole('button',{name:'返回实时',exact:true}).click();
  await page.locator('[data-option=griffin]').click();
  await expect(page.getByRole('button',{name:/推进到输入/})).toBeEnabled();
  const replay = await exported(page);
  expect(replay.mode).toBe('observed');
  expect(replay.seed).toBe(35);
  expect(replay.inputs).toHaveLength(1);
  await page.getByLabel('回放 JSON').fill(JSON.stringify({...replay, version:'old'}));
  await page.getByRole('button',{name:'读取回放'}).click();
  await expect(page.locator('.playback [role=status]')).toHaveCount(0, {timeout:60_000});
  await expect(page.getByRole('alert')).toContainText('版本');
  await expect(page.getByRole('button',{name:/推进到输入/})).toBeEnabled();
});

test('opening choices, restart, return and same-scene replay', { tag: '@smoke' }, async ({page}) => {
  await page.goto('/#research');
  const click = (name: string) => page.getByRole('button',{name, exact:true}).click();
  await expect(page.locator('.stage')).toHaveCount(0);
  await page.getByLabel('秘技目标').selectOption('sparkle');
  await click('上移刻律德菈');
  await click('开始战斗');
  const custom = await exported(page);
  expect(custom.opening.techniques[0]).toEqual({actor:'cerydra',target:'sparkle'});
  await click('返回配置');
  await expect(page.getByLabel('秘技目标')).toHaveValue('sparkle');
  await page.getByLabel('场景',{exact:true}).selectOption('remembrance-moc');
  await picture(page,'config-remembrance');
  await page.getByLabel('场景',{exact:true}).selectOption('break-moc');
  for (const [width,height] of [[390,844],[820,960],[1440,900]] as const) {
    await page.setViewportSize({width,height});
    await picture(page,'config-' + width);
  }
  await click('开始战斗');
  await page.getByRole('button',{name:/推进到输入/}).click();
  await expect(page.locator('.implant')).not.toHaveCount(0);
  await picture(page,'technique-break');
  await page.locator('.enemy-field [data-entity=black-griffin] .info').click();
  await page.locator('.effect-heading').filter({hasText:'额外火弱点'}).first().scrollIntoViewIfNeeded();
  await picture(page,'technique-implant');
  await page.keyboard.press('Escape');
  await page.locator('.squad [data-entity=firefly] .info').click();
  await expect(page.getByRole('dialog')).toContainText('击破特攻');
  await page.locator('.effect-heading').filter({hasText:'弃旧，恋新'}).first().scrollIntoViewIfNeeded();
  await picture(page,'technique-firefly');
  await page.keyboard.press('Escape');
  const replay = await exported(page);
  await click('战斗设置');
  await click('重新开战');
  const initial = await exported(page);
  expect(initial.opening).toEqual(replay.opening);
  expect(initial.end).toBe(0);
  await click('返回配置');
  await click('无秘技');
  await click('开始战斗');
  await page.locator('[data-tab=replay]').click();
  await page.getByLabel('回放 JSON').fill(JSON.stringify(replay));
  await click('读取回放');
  await expect(page.locator('.playback [role=status]')).toHaveCount(0, {timeout:60_000});
  await expect(page.locator('.implant')).not.toHaveCount(0);
  await picture(page,'replay-restored');
  await click('返回配置');
  await expect(page.locator('article.active')).toHaveCount(4);
});

test('elation-moc · live party, recovery bar and two-wave replay', async ({page}) => {
  const expected = reference('elation-moc');
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption('elation-moc');
  await page.getByRole('button',{name:'无秘技'}).click();
  await page.getByRole('button',{name:'开始战斗'}).click();
  await page.getByText('推进到输入',{exact:false}).click();
  for (const name of ['隐藏分','爆点','愿力','美学底本']) await expect(page.locator('.squad')).toContainText(name);
  await expect(page.locator('.rail [data-entity=aha]').first()).toBeVisible();
  await picture(page,'elation-party');
  let observed = false;
  for (const input of expected.inputs) {
    const boss = page.locator('.enemy-field [data-entity=pam-king]');
    if (!observed && await boss.locator('.recovery-marker').count()) {
      await expect(boss.locator('.blocked-hp')).toBeVisible();
      await expect(boss.locator('.recovery-marker')).toHaveAttribute('title',/40%/);
      await picture(page,'elation-recovery');
      await boss.locator('.info').click();
      await expect(page.getByRole('dialog')).toContainText('可回复生命上限');
      await page.keyboard.press('Escape');
      observed = true;
    }
    await page.locator(input.kind === 'ultimate' ? `[data-ultimate="${input.actor}"]` : `[data-option="${input.selected}"]`).click();
  }
  expect(observed).toBe(true);
  await expect(page.locator('.battle-input')).toContainText('战斗胜利');
  expect(await exported(page)).toEqual(expected);
  await page.getByRole('button',{name:'读取回放'}).click();
  await expect(page.locator('.playback [role=status]')).toHaveCount(0, {timeout:60_000});
  await expect(page.locator('.battle-input')).toContainText('战斗胜利');
});

test('elation-moc · Sparxie internal choice and historical damage inspection', async ({page}) => {
  const expected = reference('elation-moc');
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption('elation-moc');
  await page.getByRole('button',{name:'无秘技'}).click();
  await page.getByRole('button',{name:'开始战斗'}).click();
  await page.getByText('推进到输入',{exact:false}).click();
  for (const input of expected.inputs) {
    if (input.context.actor === 'sparxie' && input.window?.kind === 'skill') break;
    if (input.kind !== 'choice') throw new Error('Unexpected opening');
    await page.locator(`[data-option="${input.selected}"]`).click();
  }
  await page.locator('[data-option=skill]').click();
  await expect(page.locator('[data-option=continue]')).toBeVisible();
  await expect(page.locator('[data-option=celestial]')).toBeVisible();
  await expect(page.locator('[data-option=skill]')).toHaveCount(0);
  await page.locator('[data-option=celestial]').click();
  await page.locator('[data-tab=history]').click();
  await page.locator('.battle-row-action').filter({hasText:'信号溢出'}).click();
  await expect(page.locator('.past')).toContainText('历史回看');
  await page.locator('.damage-link').click();
  await page.locator('.battle-attack-damage button').first().click();
  await expect(page.locator('.battle-trace-detail')).toBeVisible();
});

test('remembrance-black-echo-moc · manual random, read-only history and replay exchange', async ({page}) => {
  const id = 'remembrance-black-echo-moc';
  const click = (name: string) => page.getByRole('button',{ name, exact:true }).click();
  await page.goto('/#research');
  await page.getByLabel('场景',{exact:true}).selectOption(id);
  await expect(page.getByRole('button',{name:'录像配置'})).toHaveCount(0);
  await page.getByLabel('决策模式').selectOption('observed');
  await click('开始战斗');
  await page.getByRole('button',{name:/单步/}).click();
  await page.getByRole('button',{name:/推进到输入/}).click();
  const choice = page.locator('[data-option=claymore]');
  await expect(choice).toBeEnabled();
  await page.locator('[data-tab=history]').click();
  await page.getByLabel('历史检查点',{exact:true}).selectOption('checkpoint:system:opening');
  await expect(page.locator('.choices button:enabled')).toHaveCount(0);
  await expect(page.locator('.past')).toHaveAttribute('data-checkpoint', 'checkpoint:system:opening');
  expect((await exported(page)).inputs).toHaveLength(0);
  await page.locator('.past').getByRole('button',{name:'返回实时',exact:true}).click();
  await choice.click();
  await page.locator('[data-tab=history]').click();
  const replay = await exported(page);
  expect(replay).toMatchObject({ scenarioKey:id, mode:'observed', inputs:[{selected:'claymore'}] });
  await click('返回配置');
  await page.getByLabel('场景',{exact:true}).selectOption('acheron-moc');
  await click('开始战斗');
  await page.locator('[data-tab=replay]').click();
  for (const saved of [replay, JSON.parse(readFileSync('scenarios/' + id + '/functional-stable-av-1.json','utf8'))]) {
    const box = page.getByLabel('回放 JSON');
    if (!await box.isVisible()) await page.locator('[data-tab=replay]').click();
    await box.fill(JSON.stringify(saved));
    await click('读取回放');
  await expect(page.locator('.playback [role=status]')).toHaveCount(0, {timeout:60_000});
    await expect(page.locator('.brand')).toContainText('遐蝶队伍');
    if (await box.isVisible()) await page.locator('[data-tab=replay]').click();
    expect(await exported(page)).toEqual(saved);
  }
});
