import { installSyntheticHands } from '../syntheticHands';
import { expect, test } from '@playwright/test';

// Only the worker results and camera clock are synthetic. Drive the actual diagnostic controls.
test('T29–T31 left-hand identification, mirror display, calibration failure and retry, reports', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.locator('#start').click();
  await expect(page.getByRole('status')).toHaveText('识别就绪');
  await page.locator('#identify').click();
  await page.clock.runFor(2300);
  await expect(page.locator('#collect')).toBeEnabled();
  const pose = async (offset: number, angle: number) =>
    page.evaluate(([s, a]) => Reflect.get(window, 'setPose')(s, a, true), [offset, angle]);
  const capture = async (s: number, a: number, ms: number) => {
    await pose(s, a);
    await page.locator('#collect').click();
    await page.clock.runFor(ms);
  };
  await capture(0, 0, 4300);
  await expect(page.locator('#collect')).toContainText('抬高');
  await capture(0.01, 0, 3300);
  await expect(page.locator('#progress')).toContainText('目标 2%');
  await page.clock.runFor(9300);
  await expect(page.locator('#collect')).toBeEnabled();
  await capture(0.05, 0.17, 3300);
  await capture(-0.23, 0, 3300);
  await capture(0, 0.5, 3300);
  await capture(0, -0.51, 3300);
  await expect(page.locator('#run')).toBeEnabled();
  await pose(0, 0);
  await page.clock.runFor(1000);
  await expect(page.locator('#readout')).toContainText('ENGAGED');
  await pose(0.345, -0.51);
  await page.clock.runFor(900);
  const axes = (await page.locator('#readout').innerText()).split('\n').slice(2, 4);
  expect(axes).toEqual(['滚转  原始 1.00  档位 3  滤波 1.00', '俯仰  原始 1.00  档位 2  滤波 1.00']);
  await page.locator('#mirror').uncheck();
  await page.clock.runFor(100);
  expect((await page.locator('#readout').innerText()).split('\n').slice(2, 4)).toEqual(axes);
  await page.locator('#condition').fill('synthetic test');
  await pose(0, 0);
  await page.locator('#run').click();
  await page.clock.runFor(4650);
  await page.locator('#cancel').click();
  await page.locator('#stop').click();
  await page.locator('#report').click();
  const report = JSON.parse(await page.locator('#output').inputValue());
  expect(report.thresholds.counts.neutral).toBe(1);
  expect(report.trials[0].covered).toBe(true);
  expect(report.calibration.map((a: { accepted: boolean }) => a.accepted)).toEqual([
    true,
    false,
    true,
    true,
    true,
    true,
  ]);
  expect(report.interruptions).toHaveLength(1);
  expect(report.thresholds.sessionThresholds).toBe('INCOMPLETE');
});
