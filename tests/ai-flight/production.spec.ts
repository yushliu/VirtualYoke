import { expect, test } from '@playwright/test';
import { installSyntheticHands } from '../syntheticHands';

test('T28/T36 denied or cancelled camera keeps the simulator paused and keyboard fallback explicit', async ({
  page,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Denied', 'NotAllowedError');
    };
  });
  await page.goto('./');
  await page.locator('#toggle').click();
  await page.keyboard.press('v');
  await expect(page.locator('#yoke-message')).toContainText('拒绝');
  await expect(page.locator('#toggle')).toBeDisabled();
  const tick = await page.locator('#tick').textContent();
  await page.keyboard.press('p');
  await expect(page.locator('#tick')).toHaveText(tick!);
  await page.locator('#yoke-off').click();
  await expect(page.locator('#toggle')).toBeEnabled();
  await expect(page.locator('#tick')).toHaveText(tick!);
  await page.locator('#toggle').click();
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  await page.reload();
  await expect(page.locator('#mode-hint')).toHaveText('方向由键盘控制');
});
test('T32–T36 production calibration, exclusive controls, bounded adjustment, explicit resume and fallback', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.locator('#yoke-enable').click();
  const capture = page.locator('#yoke-capture');
  await expect(capture).toBeEnabled();
  await capture.click();
  await page.clock.runFor(2250);
  const pose = (s: number, a: number, one = false) =>
    page.evaluate(([s, a, one]) => Reflect.get(window, 'setPose')(s, a, one), [s, a, one]);
  for (const [scale, angle, ms] of [
    [1, 0, 4300],
    [0.99, 0, 3300],
    [1.23, 0, 3300],
    [1, 0.5, 3300],
    [1, -0.5, 3300],
  ] as const) {
    await pose(scale, angle);
    await capture.click();
    await page.clock.runFor(ms);
    if (scale === 0.99) {
      await expect(page.locator('#yoke-message')).toContainText('目标 4%');
      await pose(0.95, 0.16);
      await page.clock.runFor(1400);
      await expect(capture).toContainText('前推');
    }
  }
  await expect(page.locator('#toggle')).toBeDisabled();
  await pose(1, 0);
  await page.clock.runFor(450);
  await page.locator('#toggle').click();
  await page.locator('#scene').focus();
  await page.keyboard.down('w');
  await page.keyboard.down('q');
  await page.keyboard.down('a');
  await page.keyboard.press('g');
  await page.keyboard.down('r');
  await page.clock.runFor(3000);
  await page.keyboard.up('r');
  await expect(page.locator('#power')).toHaveText('100%');
  await expect(page.locator('#elevator')).toHaveText('0%');
  await expect(page.locator('#rudder')).toHaveText('0%');
  await pose(0.8, -0.5);
  await page.clock.runFor(500);
  await expect(page.locator('#elevator')).toHaveText(/9[0-9]%|100%/);
  await expect(page.locator('#rudder')).toHaveText(/4[0-5]%/);
  await expect(page.locator('#aileron')).toHaveText('0%');
  await pose(1, 0, true);
  await page.clock.runFor(80);
  await page.keyboard.down('f');
  await page.clock.runFor(900);
  await page.keyboard.up('f');
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  await expect(page.locator('#elevator')).toHaveText('0%');
  const power = await page.locator('#power').textContent();
  expect(parseInt(power!)).toBeLessThan(100);
  await page.clock.runFor(2200);
  await expect(page.locator('#status')).toHaveText('已暂停');
  const tick = await page.locator('#tick').textContent();
  await pose(0.8, -0.5);
  await page.clock.runFor(500);
  await page.keyboard.press('p');
  await expect(page.locator('#tick')).toHaveText(tick!);
  await pose(1, 0);
  await page.clock.runFor(500);
  await expect(page.locator('#toggle')).toBeEnabled();
  await expect(page.locator('#tick')).toHaveText(tick!);
  await page.locator('#toggle').click();
  await page.clock.runFor(200);
  await expect(page.locator('#tick')).not.toHaveText(tick!);
  await page
    .locator('video')
    .evaluate((v) =>
      ((v as HTMLVideoElement).srcObject as MediaStream)
        .getVideoTracks()[0]!
        .dispatchEvent(new Event('ended')),
    );
  await expect(page.locator('#status')).toHaveText('已暂停');
  await expect(page.locator('#toggle')).toBeDisabled();
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  await page.locator('#yoke-off').click();
  await expect(page.locator('#status')).toHaveText('已暂停');
  await expect(page.locator('#power')).toHaveText(power!);
});
test('T01/T28/T38/T39 local subpath real model with virtual camera, repeated release, no external traffic', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(90000);
  const paths = new Set<string>(),
    forbidden: string[] = [],
    errors: string[] = [];
  await context.route('**/*', (r) => {
    const u = new URL(r.request().url());
    paths.add(u.pathname);
    if (u.origin !== new URL(baseURL!).origin || r.request().method() !== 'GET') {
      forbidden.push(u.origin);
      return r.abort();
    }
    return r.continue();
  });
  await context.grantPermissions(['camera']);
  await page.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints?.audio !== false) throw Error('Microphone request');
      return get(constraints);
    };
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('websocket', () => forbidden.push('WebSocket'));
  await page.goto('./');
  expect([...paths].some((p) => p.includes('gesture-assets'))).toBe(false);
  for (let i = 0; i < 5; i++) {
    await page.locator('#yoke-enable').click();
    await expect(page.locator('#yoke-capture')).toBeEnabled({ timeout: 20000 });
    const track = await page
      .locator('video')
      .evaluateHandle((v) => ((v as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0]!);
    await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('live');
    if (i < 3) await page.locator('#reset').click();
    await page.locator('#yoke-off').click();
    await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('ended');
    await track.dispose();
    await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  }
  expect([...paths].some((p) => p.endsWith('.task'))).toBe(true);
  expect([...paths].some((p) => p.endsWith('.wasm'))).toBe(true);
  expect([...paths].every((p) => p.startsWith('/gestureflight/'))).toBe(true);
  expect(forbidden).toEqual([]);
  expect(errors).toEqual([]);
  expect(
    await page.evaluate(async () => [
      Object.keys(localStorage),
      Object.keys(sessionStorage),
      await indexedDB.databases(),
    ]),
  ).toEqual([['gestureflight.settings.v1'], [], []]);
});
