import { expect, test } from '@playwright/test';
import { setTimeout as sleep } from 'node:timers/promises';

test('manual pause discards ten seconds of elapsed time and reset returns to tick zero', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.goto('./');
  await page.getByRole('button', { name: '开始仿真' }).click();
  await page.clock.runFor(1000);
  const tick = page.locator('#tick');
  const before = Number(await tick.textContent());
  expect(before).toBeGreaterThan(55);
  expect(before).toBeLessThanOrEqual(60);
  await page.getByRole('button', { name: '暂停' }).click();
  const frozen = Number(await tick.textContent());
  await page.clock.fastForward(10_000);
  await expect(tick).toHaveText(String(frozen));
  await page.getByRole('button', { name: '继续仿真' }).click();
  await page.clock.runFor(100);
  const advanced = Number(await tick.textContent()) - frozen;
  expect(advanced).toBeGreaterThan(0);
  expect(advanced).toBeLessThanOrEqual(6);
  await expect(page.locator('#debt')).toHaveText('0');
  await page.getByRole('button', { name: '重置' }).click();
  await expect(tick).toHaveText('0');
  await expect(page.getByRole('button', { name: '开始仿真' })).toBeEnabled();
});

test('a page hidden in the browser back/forward cache for ten seconds requires explicit resume', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.goto('./');
  await page.getByRole('button', { name: '开始仿真' }).click();
  await page.clock.runFor(100);
  await page.clock.fastForward(200); // A slow foreground frame incurs debt before navigation.

  await page.evaluate(() => {
    const data = document.documentElement.dataset;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        data.hiddenTick = document.getElementById('tick')!.textContent!;
        data.hiddenDebt = document.getElementById('debt')!.textContent!;
      }
    }, { capture: true });
    window.addEventListener('pageshow', event => { data.restored = String(event.persisted); });
  });
  await page.goto('about:blank');
  await sleep(10_000);
  await page.goBack({ waitUntil: 'commit' });
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-restored', 'true');
  // Advance the controlled frame clock by the time actually spent in bfcache.
  await page.clock.fastForward(10_000);
  const frozenTick = Number(await root.getAttribute('data-hidden-tick'));
  const frozenDebt = Number(await root.getAttribute('data-hidden-debt'));
  expect(frozenTick).toBeGreaterThan(1);
  expect(frozenDebt).toBeGreaterThan(0);
  const tick = page.locator('#tick');
  const debt = page.locator('#debt');
  await expect(page.getByRole('status')).toHaveText('已暂停');
  await expect(tick).toHaveText(String(frozenTick));
  await expect(debt).toHaveText(String(frozenDebt));

  await page.getByRole('button', { name: '继续仿真' }).click();
  await page.clock.runFor(100);
  const advanced = Number(await tick.textContent()) - frozenTick;
  expect(advanced).toBeGreaterThan(0);
  expect(advanced).toBeLessThanOrEqual(6); // At 60 Hz only the new 100 ms can contribute ticks.
  await expect(debt).toHaveText(String(frozenDebt));
});

test('WebGL context loss pauses until restoration and explicit resume', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: '开始仿真' }).click();
  await expect.poll(async () => Number(await page.locator('#tick').textContent())).toBeGreaterThan(0);
  const extension = await page.evaluateHandle(() => document.querySelector<HTMLCanvasElement>('#scene')!
    .getContext('webgl2')!.getExtension('WEBGL_lose_context')!);
  await extension.evaluate(ext => ext.loseContext());
  await expect(page.getByRole('status')).toContainText('图形上下文已丢失');
  await expect(page.locator('#toggle')).toBeDisabled();
  const frozen = await page.locator('#tick').textContent();
  await extension.evaluate(ext => ext.restoreContext());
  await expect(page.getByRole('button', { name: '继续仿真' })).toBeEnabled();
  await expect(page.locator('#tick')).toHaveText(frozen!);
  await page.getByRole('button', { name: '继续仿真' }).click();
  await expect.poll(async () => Number(await page.locator('#tick').textContent())).toBeGreaterThan(Number(frozen));
});
