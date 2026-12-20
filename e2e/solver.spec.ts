import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

test('automatic search reports its budget and can be cancelled after returning to configuration', { tag: '@smoke' }, async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/#battle');
  await page.getByRole('button', { name: '快速配置', exact: true }).click();
  await page.getByRole('button', { name: /流萤/ }).click();
  await page.getByRole('button', { name: '配置秘技' }).click();
  const solver = page.getByRole('region', { name: '自动求解' });
  const budget = solver.getByRole('spinbutton', { name: '时间预算（秒）' });
  const start = solver.getByRole('button', { name: '开始求解' });
  const progress = solver.getByRole('status');
  await budget.fill('0');
  await expect(start).toBeDisabled();
  await budget.fill('1');
  const launched = page.waitForEvent('worker');
  await start.click();
  await launched;
  await expect(progress).toContainText('搜索预算耗尽', { timeout: 15_000 });
  await expect(progress).toContainText('节点');
  await expect(solver.getByRole('button', { name: '下载回放' })).toHaveCount(0);

  await budget.fill('120');
  await start.click();
  await page.getByRole('button', { name: '返回编队' }).click();
  await page.getByRole('button', { name: '配置秘技' }).click();
  await solver.getByRole('button', { name: '取消搜索' }).click();
  await expect(progress).toContainText('搜索已取消');
  await expect(start).toBeEnabled();
  expect(errors).toEqual([]);
});

test('imports a locally generated solver victory into a clean browser', async ({ page }) => {
  const replayFile = process.env.HSR_SOLVER_BENCHMARK_REPLAY;
  test.skip(!replayFile, 'Requires a local solver victory');
  if (!replayFile) return;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/#battle');
  await expect(page.getByText('角色库为空', { exact: true })).toBeVisible();
  await page.getByLabel('导入 Schema 4 Replay').setInputFiles(replayFile);
  await expect(page.getByText('只读回放', { exact: true })).toBeVisible({ timeout: 60_000 });
  const positions = page.getByRole('combobox', { name: '观察节点', exact: true });
  await positions.selectOption(String(await positions.getByRole('option').count() - 1));
  await expect(page.getByRole('heading', { name: '战斗胜利', exact: true }).first()).toBeVisible();
  await page.locator('[data-tab=replay]').click();
  await page.getByRole('button', { name: '查看操作轴', exact: true }).click();
  const expected = await readFile(join(dirname(replayFile), 'operation-axis.txt'), 'utf8');
  await expect.poll(async () => (await page.getByRole('textbox', { name: '操作轴' }).inputValue()).trimEnd())
    .toBe(expected.trimEnd());
  expect(errors).toEqual([]);
});
