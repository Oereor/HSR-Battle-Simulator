import { test, expect, type Page } from '@playwright/test';
import { join } from 'node:path';
import { syntheticEnka } from '../tests/fixtures/configuration.js';
import { assemble } from '../src/battle/assemble.js';
import { exportPortableReplay } from '../src/battle/portable-replay.js';
import { PlaybackProjection } from '../src/battle/playback.js';
import { formatBattleNumber } from '../src/battle/presentation.js';
import { importLibrary } from '../src/app/library.js';

test.beforeEach(({ page }) => { page.on('pageerror', error => { throw error; }); });

const stageOne = '混沌回忆 · 第 1037 期 · 第 12 层 · 节点 1';

async function captureConfiguration(page: Page, name: string) {
  if (process.env.CONFIG_SCREENSHOTS) {
    await page.evaluate(async () => { await Promise.all(Array.from(document.images, image => image.decode())); });
    await page.screenshot({ path: join(process.env.CONFIG_SCREENSHOTS, name + '.png'), animations: 'disabled', fullPage: true });
  }
}

async function finishPresentation(page: Page) {
  const settlement = page.getByRole('button', { name: /继续结算/ });
  const battleView = page.locator('main[data-view]');
  let observations = 0;
  for (let remaining = 40; remaining > 0 && await settlement.isVisible(); remaining--) {
    await expect(battleView).toHaveAttribute('data-view', 'settlement');
    await expect(page.locator('.controls button[data-option]:enabled')).toHaveCount(0);
    await expect(page.locator('.past')).toHaveCount(0);
    await settlement.click();
    observations++;
  }
  await expect(battleView).toHaveAttribute('data-view', 'live');
  return observations;
}

test('starts an Arbitration King with its selected quadrant', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/#battle');
  await page.getByLabel('导入本地 Enka JSON').setInputFiles({
    name: 'party.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(syntheticEnka(1306, 1409))),
  });
  await page.locator('[data-build]').nth(0).getByRole('button', { name: '加入队伍' }).click();
  await page.getByRole('combobox', { name: '战斗节点', exact: true }).click();
  await page.getByRole('option', { name: '异相仲裁 · 喜笑与悲泣 · 将杀王棋•绝境', exact: true }).click();
  await expect(page.getByText('棋局特性 · 残秽+、均衡+、鳞甲+')).toBeVisible();
  await expect(page.getByText('游戏内时限 · 500 AV')).toBeVisible();
  const start = page.getByRole('button', { name: '开始战斗', exact: true });
  const quadrant = page.getByRole('combobox', { name: '裁决象限', exact: true });
  await expect(page.getByText('请选择裁决象限', { exact: true })).toBeVisible();
  const next = page.getByRole('button', { name: '配置秘技', exact: true });
  await expect(next).toBeDisabled();
  await quadrant.click();
  await page.getByRole('option', { name: '清扫时间', exact: true }).click();
  await next.click();
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page.locator('.battle-location')).toHaveAttribute('data-stage', '30512022');
  await expect(page.locator('.rail').getByText('剩余时限')).toContainText('500.00 / 500 AV');
  if (!await page.getByLabel('回放 JSON').isVisible()) await page.locator('[data-tab=replay]').click();
  await page.getByRole('button', { name: '生成回放' }).click();
  const replay = JSON.parse(await page.getByLabel('回放 JSON').inputValue());
  expect(replay.battle.configuration.quadrant).toBe(3033096);
});

test('generic local library, team, replay and history workflow', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/#battle');
  const file = { name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(syntheticEnka(1306, 1409, 1306))) };
  await page.getByLabel('导入本地 Enka JSON').setInputFiles([file, { ...file, name: 'second.json' }]);
  await expect(page.locator('[data-build]')).toHaveCount(6);
  await page.locator('[data-build]').nth(0).getByRole('button', { name: '加入队伍' }).click();
  await page.locator('[data-build]').nth(1).getByRole('button', { name: '加入队伍' }).click();
  await page.getByRole('button', { name: '花火 · 站位与配装' }).click();
  await page.getByRole('button', { name: '后移站位 花火' }).click();
  await expect(page.locator('.party-member strong')).toHaveText(['风堇', '花火']);
  await page.getByRole('combobox', { name: '战斗节点', exact: true }).click();
  await page.getByRole('option', { name: stageOne, exact: true }).click();
  await expect(page.locator('.party-member')).toHaveCount(2);
  await expect(page.getByText('角色库与草稿已保存在当前浏览器')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-build]')).toHaveCount(6);
  await expect(page.locator('.party-member strong')).toHaveText(['风堇', '花火']);
  await expect(page.getByRole('combobox', { name: '战斗节点', exact: true })).toContainText(stageOne);
  await page.getByLabel('导入本地 Enka JSON').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await expect(page.getByText(/导入失败/)).toBeVisible();
  await expect(page.locator('[data-build]')).toHaveCount(6);
  await page.getByRole('button', { name: /配置秘技/ }).click();
  await page.getByRole('checkbox', { name: '花火', exact: true }).click();
  await page.getByRole('button', { name: '开始战斗', exact: true }).click();
  await expect(page.getByRole('heading', { name: '战斗模拟器', exact: true })).toBeVisible();
  await expect(page.locator('.battle-location')).toHaveAttribute('data-stage', '30127121');
  const battlefieldArt = page.locator('.enemy-field .artwork img');
  const timelineArt = page.locator('.rail .hostile .medallion img');
  await expect(battlefieldArt).toHaveCount(2);
  await expect(timelineArt).toHaveCount(2);
  for (const [images, folder] of [[battlefieldArt, 'figures'], [timelineArt, 'icons']] as const) {
    const loaded = await images.evaluateAll(async elements => Promise.all(elements.map(async element => {
      const image = element as HTMLImageElement;
      await image.decode();
      return image.naturalWidth > 0 ? new URL(image.src).pathname : '';
    })));
    expect(loaded.sort()).toEqual(['4033030', '5013010'].map(id => '/art/' + folder + '/Monster_' + id + '.webp'));
  }

  const battleView = page.locator('main[data-view]');
  await page.getByRole('button', { name: /推进到输入/ }).click();
  expect(await finishPresentation(page)).toBeGreaterThan(0);
  await expect(page.getByRole('combobox', { name: '观察节点', exact: true })).toHaveCount(0);
  if (!await page.getByLabel('回放 JSON').isVisible()) await page.locator('[data-tab=replay]').click();
  await page.getByRole('button', { name: '生成回放' }).click();
  const json = await page.getByLabel('回放 JSON').inputValue();
  const exchange = JSON.parse(json);
  expect(exchange.battle.schema).toBe(4);
  expect(exchange.battle.configuration.party).toHaveLength(2);
  expect(json).not.toContain('SYNTHETIC-ACCOUNT-MARKER');
  await page.getByRole('button', { name: '上一观察节点', exact: true }).click();
  await page.getByRole('combobox', { name: '观察节点', exact: true }).selectOption('0');
  await expect(battleView).toHaveAttribute('data-view', 'history');
  await expect(page.locator('.controls button[data-option]:enabled')).toHaveCount(0);
  await page.keyboard.press('1');
  await page.getByRole('button', { name: '生成回放' }).click();
  expect(JSON.parse(await page.getByLabel('回放 JSON').inputValue()).battle).toEqual(exchange.battle);
  await page.locator('.past').getByRole('button', { name: '返回实时' }).click();
  await expect(battleView).toHaveAttribute('data-view', 'live');
  await page.getByRole('button', { name: '返回配置', exact: true }).click();
  const invalid = structuredClone(exchange.battle);
  invalid.identity.engine = 'unsupported-engine';
  await page.getByLabel('导入 Schema 4 Replay').setInputFiles({ name: 'invalid-replay.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) });
  await expect(page.getByRole('alert')).toContainText('identity.engine');
  await page.getByRole('button', { name: '返回当前战斗', exact: true }).click();
  if (!await page.getByLabel('回放 JSON').isVisible()) await page.locator('[data-tab=replay]').click();
  await page.getByRole('button', { name: '生成回放' }).click();
  expect(JSON.parse(await page.getByLabel('回放 JSON').inputValue()).battle).toEqual(exchange.battle);
  await page.getByRole('button', { name: '返回配置', exact: true }).click();
  await page.getByLabel('导入 Schema 4 Replay').setInputFiles({ name: 'portable.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exchange.battle)) });
  await expect(page.getByText('只读回放', { exact: true })).toBeVisible();
  await expect(page.locator('.controls button[data-option]:enabled')).toHaveCount(0);
  await page.getByRole('button', { name: '返回配置', exact: true }).click();
  await page.getByRole('button', { name: '配置管理' }).click();
  await page.getByRole('button', { name: '清空角色库与草稿', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click();
  await page.getByRole('button', { name: '编队与站位', exact: true }).click();
  await expect(page.locator('[data-build]')).toHaveCount(6);
  await page.getByRole('button', { name: '配置管理' }).click();
  await page.getByRole('button', { name: '清空角色库与草稿', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '确认清空', exact: true }).click();
  await expect(page.locator('[data-build]')).toHaveCount(0);
  await expect(page.locator('.party-member')).toHaveCount(0);
  await expect(page.getByText('角色库与草稿已保存在当前浏览器')).toBeVisible();
  await page.getByRole('button', { name: '返回当前战斗', exact: true }).click();
  await expect(page.getByText('只读回放', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-build]')).toHaveCount(0);
  await expect(page.locator('.party-member')).toHaveCount(0);
});

test('a generic battle keeps accepting skills and targets after automatic actions', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/');
  await page.getByText('快速配置', { exact: true }).click();
  await page.getByRole('button', { name: /流萤/ }).click();
  await page.getByRole('button', { name: /配置秘技/ }).click();
  await page.getByRole('button', { name: '开始战斗', exact: true }).click();
  await page.getByRole('button', { name: /推进到输入/ }).click();
  let observations = await finishPresentation(page);
  let attacks = 0;
  for (let decision = 0; decision < 18 && attacks < 3; decision++) {
    const choices = page.locator('.controls .choices button:enabled');
    const targets = page.locator('.controls .choices.targets button:enabled');
    await expect(choices.first()).toBeVisible();
    const selectingTarget = await targets.first().isVisible();
    await choices.first().click();
    observations += await finishPresentation(page);
    if (selectingTarget) attacks++;
  }
  expect(attacks).toBe(3);
  expect(observations).toBeGreaterThan(0);
});

test('portable playback preserves damage facts and export while navigation and replacement cancel timers', async ({ page }) => {
  const entries = importLibrary(syntheticEnka(1306, 1409), (() => {
    let key = 0;
    return () => 'playback-member-' + ++key;
  })()).entries;
  const assembled = assemble({ party: entries.map((entry, index) => ({ slot: index + 1, build: entry.build })), stage: 30127121, seed: 7 });
  if (!assembled.ok) throw new Error(JSON.stringify(assembled.diagnostics));
  const session = assembled.value;
  for (let step = 0; step < 24; step++) {
    const snapshot = session.runtime.advance();
    if (!snapshot.window) break;
    session.runtime.submit(snapshot.window.id, snapshot.window.options[0]!.id);
  }
  const projection = new PlaybackProjection(1);
  projection.collect(session.runtime);
  const nodes = projection.nodes();
  const damageIndex = nodes.findIndex(node => node.totals.ally > 0 || node.totals.enemy > 0);
  const emptyIndex = nodes.findIndex(node => !node.damage.length);
  expect(damageIndex).toBeGreaterThanOrEqual(0);
  expect(emptyIndex).toBeGreaterThanOrEqual(0);
  const replay = exportPortableReplay(session);
  await page.goto('/');
  await page.getByLabel('导入 Schema 4 Replay').setInputFiles({ name: 'damage-replay.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(replay)) });
  await expect(page.getByText('只读回放', { exact: true })).toBeVisible();
  await page.clock.install();
  const position = page.getByRole('combobox', { name: '观察节点', exact: true });
  const damage = page.getByRole('region', { name: '总伤害', exact: true });
  await position.selectOption(String(damageIndex));
  const totals = nodes[damageIndex]!.totals;
  await expect(damage.locator('.node-total b')).toHaveText(Object.values(totals).filter(Boolean).map(formatBattleNumber));
  const text = await damage.textContent();
  await page.clock.fastForward(2400);
  expect(await damage.textContent()).toBe(text);
  await damage.getByRole('button', { name: '查看结算明细' }).click();
  const details = page.getByRole('region', { name: '结算明细', exact: true });
  await details.getByRole('combobox', { name: '逐次命中', exact: true }).selectOption('0');
  await expect(details.getByText(/理论伤害/)).toBeVisible();
  await expect(details.getByText(/计入统计伤害/)).toBeVisible();
  await expect(details.getByText(/HP 损失/)).toBeVisible();
  await position.selectOption(String(emptyIndex));
  await expect(damage).toHaveCount(0);
  await expect(details.getByText('本节点无伤害')).toBeVisible();
  await expect(page.locator('[data-damage-target]')).toHaveCount(0);
  await position.selectOption(String(damageIndex));
  await expect(damage.locator('.node-total b')).toHaveText(Object.values(totals).filter(Boolean).map(formatBattleNumber));
  await page.getByRole('button', { name: /上一观察节点/ }).click();
  await page.getByRole('button', { name: /下一观察节点/ }).click();
  await expect(position).toHaveValue(String(damageIndex));
  if (!await page.getByLabel('回放 JSON').isVisible()) await page.locator('[data-tab=replay]').click();
  await page.getByRole('button', { name: '生成回放' }).click();
  expect(JSON.parse(await page.getByLabel('回放 JSON').inputValue()).battle).toEqual(replay);
  await position.selectOption('0');
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await expect(page.getByRole('button', { name: '暂停', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '返回配置', exact: true }).click();
  await page.clock.fastForward(3000);
  await page.getByRole('button', { name: '返回当前战斗', exact: true }).click();
  await expect(position).toHaveValue('0');
  await expect(page.getByRole('button', { name: '播放', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await page.getByRole('button', { name: '战斗设置', exact: true }).click();
  await page.getByRole('button', { name: '重新开战', exact: true }).click();
  await page.clock.fastForward(3000);
  await expect(page.locator('main[data-view]')).toHaveAttribute('data-view', 'live');
  await expect(position).toHaveCount(0);
  await expect(page.getByRole('button', { name: '暂停', exact: true })).toHaveCount(0);
});

test('narrow configuration and accessible build details', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('导入本地 Enka JSON').setInputFiles({ name: 'synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(syntheticEnka(1306))) });
  await page.getByRole('button', { name: '养成详情', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('heading', { name: '技能与行迹' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('configuration review covers empty slots, four builds, diagnostics and techniques', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('角色库为空')).toBeVisible();
  await expect(page.getByRole('button', { name: '导入角色配置' })).toBeEnabled();
  await expect(page.locator('.config-empty-slot')).toHaveCount(4);
  await captureConfiguration(page, '01-empty-library');

  const roster = syntheticEnka(1306, 1409, 1306, 1412, 1407);
  roster.detailInfo.avatarDetailList.push({ ...roster.detailInfo.avatarDetailList[0]!, avatarId: 9999 });
  roster.detailInfo.avatarDetailList[2]!.level = 80;
  await page.getByLabel('导入本地 Enka JSON').setInputFiles({
    name: 'review-roster.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(roster)),
  });
  const cards = page.locator('[data-build]');
  await expect(cards).toHaveCount(6);
  await expect(page.getByText('待支持')).toBeVisible();
  for (const index of [0, 1, 3, 4]) await cards.nth(index).getByRole('button', { name: '加入队伍' }).click();
  await expect(page.locator('.party-member')).toHaveCount(4);
  await page.getByRole('button', { name: '花火 · 站位与配装' }).click();
  await page.getByRole('combobox', { name: '配装 花火' }).click();
  await page.getByRole('option', { name: /配装 3/ }).click();
  await expect(page.locator('.party-member').first()).toContainText('Lv. 80');

  await page.getByRole('combobox', { name: '战斗节点', exact: true }).click();
  await expect(page.getByRole('option', { name: stageOne, exact: true })).toBeVisible();
  await captureConfiguration(page, '02-stage-selection');
  await page.getByRole('option', { name: stageOne, exact: true }).click();
  await expect(page.locator('.party-member')).toHaveCount(4);
  await expect(page.locator('.config-wave:first-of-type img').first()).toBeVisible();
  await captureConfiguration(page, '03-four-member-team');

  await cards.nth(0).getByRole('button', { name: '养成详情' }).click();
  await expect(page.getByRole('heading', { name: '角色属性' })).toBeVisible();
  await page.keyboard.press('Escape');
  await cards.last().getByRole('button', { name: '养成详情' }).click();
  await page.getByText('支持诊断', { exact: true }).click();
  await expect(page.getByRole('dialog').locator('details[open] li').first()).toBeVisible();
  await captureConfiguration(page, '05-support-diagnostics');
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: /配置秘技/ }).click();
  const rows = page.locator('.config-technique');
  await expect(rows).toHaveCount(4);
  const names = await rows.getByRole('checkbox').evaluateAll(items => items.map(item => item.getAttribute('aria-label')!));
  for (const name of names) {
    const toggle = rows.getByRole('checkbox', { name, exact: true });
    if (await toggle.isEnabled()) await toggle.check();
  }
  await expect(rows.filter({ has: page.getByRole('checkbox', { checked: true }) })).toHaveCount(4);
  await rows.getByRole('button', { name: '提前施放 风堇' }).click();
  await expect(rows.first()).toContainText('风堇');
  const target = rows.getByRole('combobox', { name: '秘技目标 刻律德菈' });
  await target.click();
  await page.getByRole('option', { name: '遐蝶', exact: true }).click();
  await expect(target).toContainText('遐蝶');
  await expect(page.getByRole('button', { name: '开始战斗', exact: true })).toBeEnabled();
  await expect(page.getByText('角色库与草稿已保存在当前浏览器')).toBeVisible();
  await captureConfiguration(page, '06-techniques');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: '开始战斗', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await page.getByRole('button', { name: /返回编队/ }).click();
  await expect(page.locator('.party-member')).toHaveCount(4);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await captureConfiguration(page, '07-narrow-team');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: '配置管理' }).click();
  await page.getByRole('button', { name: '快速配置', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /流萤/ }).click();
  await cards.filter({ hasText: '流萤' }).getByRole('button', { name: '养成详情' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: '遗器', exact: true })).toBeVisible();
  await captureConfiguration(page, '04-character-details');
});
