import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { exportPortableReplay, parsePortableReplay, type PortableReplay } from '../src/battle/portable-replay.js';
import { completeAcceptanceSession } from '../tests/fixtures/complete-acceptance-session.js';
import { enkaFromParty } from '../tests/fixtures/configuration.js';

const nodeOne = '混沌回忆 · 第 1037 期 · 第 12 层 · 节点 1';
const nodeTwo = '混沌回忆 · 第 1037 期 · 第 12 层 · 节点 2';

function configurationWithoutLibraryKeys(configuration: PortableReplay['configuration']) {
  return { ...configuration, party: configuration.party.map(({ slot, build }) => ({
    slot, build: { ...build, key: String(build.avatarId) },
  })) };
}

async function picture(page: Page, directory: string | undefined, name: string) {
  if (!directory) return;
  await page.mouse.move(2, 2);
  await page.evaluate(async () => {
    window.scrollTo(0, 0);
    await Promise.all([...document.images].filter(image => image.offsetWidth).map(image => image.decode()));
  });
  await page.screenshot({ path: join(directory, name + '.png'), animations: 'disabled', fullPage: true });
}

async function visibleBattleState(page: Page) {
  return {
    counters: await page.locator('.counters').innerText(),
    resources: await page.locator('.squad .resources').allTextContents(),
    allies: await page.locator('.squad .identity strong').allTextContents(),
    enemies: await page.locator('.enemy-field [data-entity]').count(),
  };
}

test('manual acceptance imports Enka, wins through live controls, and downloads a portable replay', async ({ page, browser }, info) => {
  test.setTimeout(240_000);
  page.on('pageerror', error => { throw error; });

  // The maintained route supplies expected UI decisions. All actions of the
  // battle under acceptance are submitted through the browser controls below.
  const expected = exportPortableReplay(completeAcceptanceSession('acheron-moc'));
  expect(expected.goal).toMatchObject({ status: 'won', wavesCleared: 2 });
  const artifacts = process.env.PHASE44_ARTIFACTS;
  if (artifacts) await mkdir(artifacts, { recursive: true });
  const output = artifacts ?? info.outputDir;
  await mkdir(output, { recursive: true });
  const enkaFile = join(output, 'review-acheron-enka.json');
  const replayFile = join(output, 'review-acheron-victory-replay.json');
  await writeFile(enkaFile, JSON.stringify(enkaFromParty(expected.configuration), null, 2) + '\n', 'utf8');

  await page.goto('/');
  await expect(page.getByRole('button', { name: '导入角色配置' })).toBeEnabled();
  await page.getByLabel('导入本地 Enka JSON').setInputFiles(enkaFile);
  await expect(page.getByText('新增 4 份配装', { exact: true })).toBeVisible();
  const cards = page.locator('[data-build]');
  const roster = await cards.locator('strong').allTextContents();
  expect(roster).toHaveLength(4);
  for (const index of [1, 0, 2, 3]) await cards.nth(index).getByRole('button', { name: '加入队伍' }).click();
  const party = page.locator('.party-member strong');
  await expect(party).toHaveText([roster[1]!, roster[0]!, ...roster.slice(2)]);
  await page.getByRole('button', { name: '花火 · 站位与配装' }).click();
  await page.getByRole('button', { name: '后移站位 花火' }).click();
  await expect(party).toHaveText(roster);

  const stage = page.getByRole('combobox', { name: '战斗节点', exact: true });
  for (const label of [nodeOne, nodeTwo]) {
    await stage.click();
    await page.getByRole('option', { name: label, exact: true }).click();
    await expect(stage).toContainText(label);
    await expect(party).toHaveText(roster);
  }
  await picture(page, artifacts, '01-import-and-formation');

  await page.getByRole('button', { name: /配置秘技/ }).click();
  for (const name of ['灵砂', '花火', '黄泉']) await page.getByRole('checkbox', { name, exact: true }).check();
  await expect(page.locator('.config-technique.active strong')).toHaveText(['灵砂', '花火', '黄泉']);
  await expect(page.getByRole('combobox', { name: '开战方式' })).toContainText('黄泉');
  await expect(page.getByRole('spinbutton', { name: '随机种子' })).toHaveValue('1');
  await picture(page, artifacts, '02-opening-techniques');
  await page.getByRole('button', { name: '开始战斗', exact: true }).click();
  await expect(page.locator('.battle-location')).toHaveAttribute('data-stage', '30127122');

  const controls = page.locator('.controls');
  const advance = controls.getByRole('button', { name: /推进到输入/ });
  const settle = controls.getByRole('button', { name: '继续结算', exact: true });
  const choices = controls.locator('.choices button[data-option]');
  const battle = page.locator('main[data-view]');
  let shown = 0;
  let sawWaveTwo = false;
  let sawPhaseTwo = false;
  let openingImage = false;

  async function observeBoard() {
    const label = await page.locator('.counters').innerText();
    if (!sawWaveTwo && label.includes('第 2 波')) {
      sawWaveTwo = true;
      await picture(page, artifacts, '04-wave-two');
    }
    if (!sawPhaseTwo && label.includes('第 2 阶段')) {
      sawPhaseTwo = true;
      await picture(page, artifacts, '05-boss-phase-two');
    }
  }

  async function presentSettlement() {
    for (let remaining = 80; remaining > 0 && await settle.isVisible(); remaining--) {
      await expect(battle).toHaveAttribute('data-view', 'settlement');
      await expect(choices).toHaveCount(0);
      if (!openingImage) {
        openingImage = true;
        await picture(page, artifacts, '03-opening-resolution');
      }
      if (!sawPhaseTwo) await observeBoard();
      await settle.click();
      shown++;
    }
    await expect(battle).toHaveAttribute('data-view', 'live');
    if (!sawPhaseTwo) await observeBoard();
  }

  await advance.click();
  let ultimates = 0;
  let targetSelections = 0;
  for (const operation of expected.inputs) {
    await presentSettlement();
    if (!await choices.first().isVisible() && await advance.isVisible()) {
      await advance.click();
      await presentSettlement();
    }
    expect(operation.window, 'The maintained route uses only normal legal input windows').toBeDefined();
    const visibleOptions = await choices.evaluateAll(elements => elements.map(button => button.getAttribute('data-option')));
    expect(visibleOptions, 'Legal choices at input tick ' + operation.tick).toEqual(operation.window?.options);
    if (operation.kind === 'ultimate') {
      await controls.locator(`button[data-ultimate=${JSON.stringify(operation.actor)}]`).click();
      ultimates++;
    } else {
      await choices.and(controls.locator(`[data-option=${JSON.stringify(operation.selected)}]`)).click();
      if (operation.window?.kind === 'target') targetSelections++;
    }
  }
  await presentSettlement();
  if (await advance.isVisible()) {
    await advance.click();
    await presentSettlement();
  }
  await expect(page.getByRole('heading', { name: '战斗胜利', exact: true }).first()).toBeVisible();
  expect({ sawWaveTwo, sawPhaseTwo }).toEqual({ sawWaveTwo: true, sawPhaseTwo: true });
  expect(shown).toBeGreaterThan(0);
  expect(ultimates).toBeGreaterThan(0);
  expect(targetSelections).toBeGreaterThan(1);
  const wonAt = await visibleBattleState(page);
  await picture(page, artifacts, '06-live-victory');

  await page.locator('[data-tab=replay]').click();
  const exportedDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: '下载 Replay', exact: true }).click();
  await (await exportedDownload).saveAs(replayFile);
  const actual = parsePortableReplay(await readFile(replayFile, 'utf8'));
  expect(actual.configuration.opening).toEqual(expected.configuration.opening);
  expect(configurationWithoutLibraryKeys(actual.configuration)).toEqual(configurationWithoutLibraryKeys(expected.configuration));
  expect(actual.inputs).toEqual(expected.inputs);
  expect(actual.random).toEqual(expected.random);
  expect(actual.end).toEqual(expected.end);
  expect(actual.goal).toEqual(expected.goal);

  const clean = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  try {
    const replay = await clean.newPage();
    replay.on('pageerror', error => { throw error; });
    await replay.goto(new URL('/', page.url()).href);
    await expect(replay.getByText('角色库为空', { exact: true })).toBeVisible();
    await replay.getByLabel('导入 Schema 4 Replay').setInputFiles(replayFile);
    await expect(replay.getByText('只读回放', { exact: true })).toBeVisible({ timeout: 60_000 });
    const cursor = replay.getByRole('slider', { name: '播放进度' });
    await expect(cursor).toHaveValue('0');
    await replay.getByRole('combobox', { name: '播放速度' }).selectOption('8');
    await replay.getByRole('button', { name: '播放', exact: true }).click();
    await expect.poll(async () => Number(await cursor.inputValue())).toBeGreaterThan(0);
    await replay.getByRole('button', { name: '暂停', exact: true }).click();
    const positions = replay.getByRole('combobox', { name: '观察节点', exact: true });
    const last = await positions.getByRole('option').count() - 1;
    await positions.selectOption(String(last));
    await expect(replay.getByRole('heading', { name: '战斗胜利', exact: true }).first()).toBeVisible();
    await expect(replay.locator('.controls button[data-option]:enabled, .controls button[data-ultimate]:enabled')).toHaveCount(0);
    expect(await visibleBattleState(replay)).toEqual(wonAt);
    await picture(replay, artifacts, '07-replayed-victory');
  } finally { await clean.close(); }

  const result = { legalInputs: actual.inputs.length, targetSelections, ultimates, settlementsAdvanced: shown,
    sawWaveTwo, sawPhaseTwo, goal: actual.goal, end: actual.end };
  await info.attach('manual-acceptance', { body: JSON.stringify(result, null, 2), contentType: 'application/json' });
  if (artifacts) {
    await writeFile(join(artifacts, 'review-result.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  }
});
