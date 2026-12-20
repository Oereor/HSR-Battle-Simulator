import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { completeAcceptanceSession } from '../tests/fixtures/complete-acceptance-session.js';
import { reachBlackEchoPhase } from '../tests/fixtures/black-echo-phase.js';
import { formationOccupants } from '../src/battle/formation.js';
import { actualAttackTargets, PlaybackProjection, type PlaybackNode } from '../src/battle/playback.js';
import { exportPortableReplay } from '../src/battle/portable-replay.js';
import { formatBattleNumber } from '../src/battle/presentation.js';

async function screenshot(page: Page, name: string, fullPage = false) {
  if (!process.env.BATTLEFIELD_SCREENSHOTS) return;
  await page.mouse.move(2, 2);
  if (!fullPage) await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(async () => {
    await Promise.all([...document.images].filter(img => img.offsetWidth).map(img => img.decode()));
  });
  await page.screenshot({ path: join(process.env.BATTLEFIELD_SCREENSHOTS, name + '.png'), animations: 'disabled', fullPage });
}

test('battlefield shows live input, target preview and explicit read-only history', async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  await page.goto('/');
  await page.getByRole('button', { name: '快速配置', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: /流萤/ }).click();
  await page.getByRole('button', { name: /配置秘技/ }).click();
  await page.getByRole('button', { name: '开始战斗', exact: true }).click();
  await expect(page.locator('.enemy-field .combatant')).toHaveCount(2);
  await expect(page.getByRole('region', { name: '总伤害' })).toHaveCount(0);
  await expect(page.locator('.transport-actions')).toHaveCount(0);
  await screenshot(page, '01-live-initial');

  await page.getByRole('button', { name: /推进到输入/ }).click();
  const settle = page.getByRole('button', { name: /继续结算/ });
  await expect(settle).toBeVisible();
  await expect(page.locator('.choices button:enabled')).toHaveCount(0);
  await settle.click();
  await expect(settle).toBeVisible();
  await screenshot(page, '02-automatic-action');
  for (let index = 0; index < 20 && await settle.isVisible(); index++) await settle.click();
  await expect(page.locator('main[data-view]')).toHaveAttribute('data-view', 'live');
  await expect(page.locator('.choices button:enabled').first()).toBeVisible();
  await screenshot(page, '03-live-skill');
  await page.locator('.choices button[data-option="basic"]').click();
  await expect(page.locator('[data-target-preview=true]').first()).toBeVisible();
  await screenshot(page, '04-pending-target');

  await page.locator('.enemy-field .info').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await screenshot(page, '05-live-inspector');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '上一观察节点' }).click();
  await expect(page.locator('.past')).toContainText('历史回看');
  await expect(page.locator('.choices button:enabled')).toHaveCount(0);
  await expect(page.locator('[data-target-preview=true]')).toHaveCount(0);
  await screenshot(page, '06-explicit-history');
  await page.getByRole('button', { name: '返回实时' }).click();
  await expect(page.locator('[data-target-preview=true]').first()).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
  await screenshot(page, '07-narrow-target', true);
});

test('battlefield replay shows observed targets, ordered bounce hits, summons and victory', async ({ page }) => {
  page.on('pageerror', error => { throw error; });
  const session = completeAcceptanceSession('break-moc');
  const replay = exportPortableReplay(session);
  expect(replay.goal).toMatchObject({ status: 'won', wavesCleared: 2 });
  const projection = new PlaybackProjection(0);
  projection.collect(session.runtime);
  const nodes = projection.nodes();
  const snapshot = (node: PlaybackNode) => session.runtime.checkpoint(node.checkpoint.id)!.snapshot;
  const visibleAt = (node: PlaybackNode) => {
    const entities = snapshot(node).entities;
    return new Set([...formationOccupants(entities, 'enemy'), ...formationOccupants(entities, 'ally')].map(unit => unit.definition.id));
  };

  await page.goto('/');
  await page.getByLabel('导入 Schema 4 Replay').setInputFiles({
    name: 'phase-4r3-verified-victory.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(replay)),
  });
  await expect(page.getByText('只读回放', { exact: true })).toBeVisible();
  const position = page.getByRole('combobox', { name: '观察节点' });
  const score = page.getByRole('region', { name: '总伤害' });
  async function seek(match: (node: PlaybackNode) => boolean, context: string) {
    const index = nodes.findIndex(match);
    expect(index, context).toBeGreaterThanOrEqual(0);
    await position.selectOption(String(index));
    await expect(page.getByRole('slider', { name: '播放进度' })).toHaveValue(String(index));
    await expect(page.locator('main[data-view]')).toHaveAttribute('data-view', 'replay');
    await expect(page.locator('[data-target-preview=true], .choices button:enabled')).toHaveCount(0);
    const node = nodes[index]!;
    const totals = Object.values(node.totals).filter(Boolean).map(formatBattleNumber);
    if (totals.length) await expect(score.locator('.node-total b')).toHaveText(totals);
    else await expect(score).toHaveCount(0);
    return node;
  }

  const single = await seek(node => {
    const hits = actualAttackTargets(node.damage);
    return hits.length > 0 && new Set(hits.map(hit => hit.target)).size === 1 &&
      hits.every(hit => hit.presentation?.pattern === 'single') && visibleAt(node).has(hits[0]!.target);
  }, 'single-target attack');
  const singleTarget = actualAttackTargets(single.damage)[0]!.target;
  await expect(page.locator(`[data-entity="${singleTarget}"][data-hit-role]`)).toHaveCount(1);
  await expect(page.locator('[data-hit-role]')).toHaveCount(1);
  await screenshot(page, '08-replay-single-target');

  const blast = await seek(node => {
    const visible = visibleAt(node);
    const hits = actualAttackTargets(node.damage).filter(hit => hit.presentation?.pattern === 'blast' && visible.has(hit.target));
    return hits.some(hit => hit.presentation?.primary === hit.target) && hits.some(hit => hit.presentation?.primary !== hit.target);
  }, 'blast primary and adjacent targets');
  expect(actualAttackTargets(blast.damage).length).toBeGreaterThan(1);
  await expect(page.locator('[data-hit-role=primary]').first()).toBeVisible();
  await expect(page.locator('[data-hit-role=secondary]').first()).toBeVisible();
  await screenshot(page, '09-replay-blast');

  await seek(node => {
    const hits = actualAttackTargets(node.damage);
    return hits.length > 1 && hits.every(hit => hit.presentation?.pattern === 'aoe' && !hit.presentation.primary);
  }, 'AoE without primary');
  await expect(page.locator('[data-hit-role=primary]')).toHaveCount(0);
  await screenshot(page, '10-replay-aoe');

  const bounce = await seek(node => actualAttackTargets(node.damage).filter(hit => hit.presentation?.pattern === 'bounce').length >= 3, 'bounce sequence');
  const bounceHits = actualAttackTargets(bounce.damage).filter(hit => hit.presentation?.pattern === 'bounce');
  await score.getByRole('button', { name: '查看结算明细' }).click();
  const details = page.getByRole('region', { name: '结算明细' });
  await expect(details.getByRole('list', { name: '命中顺序' }).first().getByRole('button')).toHaveText(
    bounceHits.filter(hit => hit.attack === bounceHits[0]!.attack)
      .map(hit => snapshot(bounce).entities.find(unit => unit.definition.id === hit.target)!.definition.name),
  );
  await details.getByRole('list', { name: '命中顺序' }).first().getByRole('button').first().click();
  await expect(details.getByText('HP 损失', { exact: true })).toBeVisible();
  await screenshot(page, '11-replay-bounce-details', true);
  await page.locator('[data-tab=settlement]').click();

  await seek(node => node.actions.some(action => action.kind === 'followUp') && node.damage.length > 0, 'automatic follow-up attack');
  await screenshot(page, '17-replay-follow-up');
  const largest = nodes.filter(node => node !== blast).reduce((best, node) => Math.max(best, node.damage.length), 0);
  expect(largest).toBeGreaterThanOrEqual(10);
  await seek(node => node !== blast && node.damage.length === largest, 'many-hit node');
  await score.getByRole('button', { name: '查看结算明细' }).click();
  await expect(details.getByRole('combobox', { name: '逐次命中' }).getByRole('option').first()).toHaveText('聚合显示 · ' + largest + ' 段');
  await screenshot(page, '12-replay-many-hits', true);
  await page.locator('[data-tab=settlement]').click();
  const summon = await seek(node => snapshot(node).entities.some(unit =>
    unit.definition.team === 'enemy' && unit.definition.summoner && visibleAt(node).has(unit.definition.id)), 'active enemy summon');
  const summoned = snapshot(summon).entities.find(unit => unit.definition.team === 'enemy' && unit.definition.summoner && visibleAt(summon).has(unit.definition.id))!;
  const summonArt = page.locator(`.enemy-field [data-entity="${summoned.definition.id}"] .artwork img`);
  await expect(summonArt).toBeVisible();
  await expect(summonArt).toHaveAttribute('src', /\/art\/figures\/Monster_/);
  await screenshot(page, '13-replay-summon');

  await seek(node => node.damage.some(hit => snapshot(node).entities.some(unit =>
    unit.definition.id === hit.target && unit.definition.team === 'enemy' && unit.hp <= 0 && !visibleAt(node).has(hit.target))), 'enemy leaves after receiving damage');
  await expect(page.locator('.enemy-field .departures [data-damage-target]').first()).toBeVisible();
  await screenshot(page, '15-replay-enemy-defeated');

  await position.selectOption(String(nodes.length - 1));
  await expect(page.locator('.controls')).toContainText('战斗胜利');
  await expect(page.getByRole('heading', { name: '战斗胜利', exact: true }).first()).toBeVisible();
  await screenshot(page, '16-replay-victory');
});

test('battlefield shows the real boss phase checkpoint in a historical replay', async ({ page }) => {
  test.setTimeout(150_000);
  page.on('pageerror', error => { throw error; });
  const { runtime, projection, phase } = reachBlackEchoPhase(0);
  expect(phase?.checkpoint.boundary).toBe('phase');
  const phasePoint = runtime.checkpoint(phase!.checkpoint.id)!;
  const entities = phasePoint.snapshot.entities;
  const boss = formationOccupants(entities, 'enemy').find(unit =>
    (unit.definition.hpOwner ? entities.find(owner => owner.definition.id === unit.definition.hpOwner)?.phase : unit.phase) === 2,
  );
  expect(boss?.definition.id).toBeTruthy();

  await page.goto('/#research');
  await page.getByLabel('场景', { exact: true }).selectOption('remembrance-black-echo-moc');
  await page.getByRole('button', { name: '开始战斗', exact: true }).click();
  await page.locator('[data-tab=replay]').click();
  await page.getByLabel('回放 JSON').fill(JSON.stringify({ battle: runtime.exportReplay(), observations: [] }));
  await page.getByRole('button', { name: '读取回放', exact: true }).click();
  await expect(page.locator('.counters span[title]')).toHaveAttribute('title', String(runtime.snapshot().av), { timeout: 120_000 });
  await page.locator('[data-tab=history]').click();
  const checkpoint = page.getByLabel('历史检查点', { exact: true });
  await checkpoint.selectOption(phase!.checkpoint.id, { timeout: 120_000 });
  await expect(page.locator('.past')).toHaveAttribute('data-checkpoint', phase!.checkpoint.id);
  const bossCard = page.locator(`.enemy-field [data-entity="${boss!.definition.id}"]`);
  await expect(bossCard).toContainText('第 2 阶段');
  await expect(page.locator('.choices button:enabled')).toHaveCount(0);
  await screenshot(page, '14-replay-boss-phase');

  const trueNode = projection.nodes().find(node => node.damage.some(hit => hit.trueDamage));
  if (trueNode) {
    await checkpoint.selectOption(trueNode.checkpoint.id);
    const trueHit = page.locator('.damage-numbers [data-element=true]').first();
    await expect(trueHit).toContainText('【真伤】');
    await expect(trueHit).toHaveCSS('color', 'rgb(255, 255, 255)');
    await screenshot(page, '18-replay-true-damage');
  }
});
