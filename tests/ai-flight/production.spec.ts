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
test('T32–T36 production calibration, exclusive controls, independent right-hand keyboard use, explicit resume and fallback', async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.locator('#yoke-enable').click();
  const panel = page.locator('#yoke-panel');
  await expect(panel).toHaveAttribute('data-step', 'identify');
  await expect(page.locator('#scene')).toBeHidden();
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#guide-motion')).toBeVisible();
  const cameraBox = (await page.locator('.yoke-preview').boundingBox())!;
  const motionBox = (await page.locator('#guide-motion').boundingBox())!;
  expect(motionBox.x).toBeGreaterThanOrEqual(cameraBox.x + cameraBox.width);
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  await page.clock.runFor(900);
  await expect(panel).toHaveAttribute('data-step', 'neutral');
  const pose = (s: number, a: number, one = true) =>
    page.evaluate(([s, a, one]) => Reflect.get(window, 'setPose')(s, a, one), [s, a, one]);
  for (const [offset, angle, ms] of [
    [0, 0, 4300],
    [0.01, 0, 3300],
    [-0.23, 0, 3300],
    [0, 0.5, 3300],
    [0, -0.5, 3300],
  ] as const) {
    await pose(offset, angle);
    await page.clock.runFor(ms);
    if (offset === 0.01) {
      await expect(page.locator('#yoke-message')).toContainText('目标 2%');
      await pose(0.05, 0.16);
      await page.clock.runFor(1400);
      await expect(panel).toHaveAttribute('data-step', 'down');
      await expect(page.locator('#guide-view')).toHaveText('镜像正面');
    }
  }
  await expect(page.locator('#scene')).toBeVisible();
  await expect(panel).not.toHaveAttribute('data-step');
  await expect(page.locator('#guide-motion')).toBeHidden();
  await expect(page.locator('#notice')).toContainText('左手设定完成');
  // The final calibration pose is a right turn. Start must already be available.
  await expect(page.locator('#toggle')).toBeEnabled();
  await expect(page.locator('#toggle')).toBeFocused();
  await expect(page.locator('#tick')).toHaveText('0');
  await expect(page.locator('#yoke-message')).toContainText('按 P');
  await page.locator('#toggle').click();
  await page.clock.runFor(400);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  await expect(page.locator('#elevator')).toHaveText('0%');
  expect(parseInt(await page.locator('#rudder').innerText())).toBeGreaterThan(15);
  await pose(0, 0);
  await page.clock.runFor(450);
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
  await pose(0.34, -0.5);
  await page.clock.runFor(500);
  await expect(page.locator('#elevator')).toHaveText(/9[0-9]%|100%/);
  await expect(page.locator('#rudder')).toHaveText(/4[0-5]%/);
  await expect(page.locator('#aileron')).toHaveText('0%');
  await pose(0.13, -0.26);
  await page.clock.runFor(800);
  const halfPitch = await page.locator('#elevator').innerText();
  const halfTurn = await page.locator('#rudder').innerText();
  expect(parseInt(halfPitch)).toBeGreaterThan(10);
  expect(parseInt(halfPitch)).toBeLessThan(80);
  expect(parseInt(halfTurn)).toBeGreaterThan(5);
  expect(parseInt(halfTurn)).toBeLessThan(40);
  await page.evaluate(() => Reflect.get(window, 'setLeftSize')(1.3));
  await page.clock.runFor(500);
  await expect(page.locator('#elevator')).toHaveText(halfPitch);
  await pose(0.13, -0.26, false);
  await page.evaluate(() => Reflect.get(window, 'setRightPose')(-0.25, 0.65));
  await page.keyboard.down('b');
  await page.clock.runFor(600);
  await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#elevator')).toHaveText(halfPitch);
  await expect(page.locator('#rudder')).toHaveText(halfTurn);
  await page.keyboard.up('b');
  await pose(0.34, -0.5, false);
  await page.clock.runFor(400);
  await expect(page.locator('#elevator')).toHaveText(/9[0-9]%|100%/);
  await expect(page.locator('#rudder')).toHaveText(/4[0-5]%/);
  await pose(0.34, -0.5, true);
  await page.keyboard.down('f');
  await page.clock.runFor(3500);
  await page.keyboard.up('f');
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  await expect(page.locator('#elevator')).toHaveText(/9[0-9]%|100%/);
  const power = await page.locator('#power').textContent();
  expect(parseInt(power!)).toBeLessThan(100);
  for (const [absence, leftOnly] of [[800, false], [6200, true], [1100, false]] as const) {
    // Cover both an empty picture and the right hand remaining alone.
    await pose(0.34, -0.5, leftOnly);
    await page.evaluate(() => Reflect.get(window, 'setLeftVisible')(false));
    const tick = Number(await page.locator('#tick').textContent());
    await page.clock.runFor(absence);
    await expect(page.locator('#status')).toHaveText('仿真运行中');
    expect(Number(await page.locator('#tick').textContent())).toBeGreaterThan(tick + 20);
    await expect(page.locator('#yoke-message')).toContainText('飞行继续');
    await expect(page.locator('#elevator')).toHaveText('0%');
    await expect(page.locator('#rudder')).toHaveText('0%');
    await expect(page.locator('#power')).toHaveText(power!);
    await page.keyboard.down('b');
    await page.clock.runFor(100);
    await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.up('b');
    await pose(-0.03, 0);
    await page.clock.runFor(800);
    await expect(page.locator('#yoke-message')).toHaveText('左手控制中');
    await expect(page.locator('#elevator')).toHaveText('0%');
    await pose(0.31, -0.45);
    await page.clock.runFor(600);
    expect(parseInt(await page.locator('#elevator').innerText())).toBeGreaterThan(50);
    expect(parseInt(await page.locator('#rudder').innerText())).toBeGreaterThan(15);
  }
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
test('starts with no left hand and resumes with a tilted hand at a new height', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  const pose = async (height: number, tilt: number, x = 0) => {
    await page.evaluate(([height, tilt, x]) => {
      Reflect.get(window, 'setLeftXOffset')(x);
      Reflect.get(window, 'setPose')(height, tilt, false);
    }, [height, tilt, x]);
  };
  await page.locator('#yoke-enable').click();
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  await page.clock.runFor(1000);
  for (const [step, height, tilt] of [
    ['neutral', 0, 0], ['up', 0.12, 0], ['down', -0.12, 0],
    ['left', 0.24, 0.48], ['right', -0.24, -0.48],
  ] as const) {
    await expect(page.locator('#yoke-panel')).toHaveAttribute('data-step', step);
    await pose(height, tilt);
    await page.clock.runFor(2500);
  }
  await expect(page.locator('#scene')).toBeVisible();
  const toggle = page.locator('#toggle'), elevator = page.locator('#elevator');
  await page.evaluate(() => Reflect.get(window, 'setLeftVisible')(false));
  await page.clock.runFor(800);
  await expect(toggle).toBeEnabled();
  await expect(page.locator('#tick')).toHaveText('0');
  await page.keyboard.press('p');
  await page.clock.runFor(700);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  expect(Number(await page.locator('#tick').textContent())).toBeGreaterThan(20);
  await expect(page.locator('#yoke-message')).toContainText('左手入镜');
  await expect(elevator).toHaveText('0%');
  await expect(page.locator('#rudder')).toHaveText('0%');
  await pose(0.13, 0, 0.13);
  await page.clock.runFor(500);
  await expect(page.locator('#yoke-pitch-zone')).toHaveText('高于左肩 · 抬机头');
  expect(parseInt(await elevator.innerText())).toBeCloseTo(50, -1);
  // Translate shoulder and palm together; then lower only the palm to shoulder level.
  await page.evaluate(() => Reflect.get(window, 'setShoulderY')(0.35));
  await pose(0.28, 0, 0.13);
  await page.clock.runFor(800);
  expect(parseInt(await elevator.innerText())).toBeCloseTo(50, -1);
  await pose(0.15, 0, 0.13);
  await page.clock.runFor(800);
  await expect(page.locator('#yoke-pitch-zone')).toHaveText('左肩附近 · 俯仰中立');
  await expect(elevator).toHaveText('0%');
  await page.evaluate(() => Reflect.get(window, 'setShoulderY')(0.50));
  await pose(0.13, 0.25, 0.13);
  await page.clock.runFor(750);
  expect(parseInt((await elevator.innerText()))).toBeGreaterThan(30);
  expect(parseInt(await page.locator('#rudder').innerText())).toBeLessThan(-5);
  await page.evaluate(() => Reflect.get(window, 'setShoulderY')(null));
  await page.clock.runFor(900);
  await expect(elevator).toHaveText('0%');
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  expect(parseInt(await page.locator('#rudder').innerText())).toBeLessThan(-5);
  await page.evaluate(() => Reflect.get(window, 'setShoulderY')(0.50));
  await page.clock.runFor(750);
  expect(parseInt(await elevator.innerText())).toBeGreaterThan(30);
  await page.evaluate(() => Reflect.get(window, 'setLeftVisible')(false));
  await page.clock.runFor(650);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  await toggle.click();
  await expect(page.locator('#status')).toHaveText('已暂停');
  await pose(-0.13, -0.45, -0.10);
  await page.clock.runFor(650);
  await expect(toggle).toBeEnabled();
  await expect(page.locator('#status')).toHaveText('已暂停');
  await toggle.click();
  await page.clock.runFor(500);
  await expect(page.locator('#yoke-pitch-zone')).toHaveText('低于左肩 · 压机头');
  expect(parseInt(await elevator.innerText())).toBeCloseTo(-50, -1);
  expect(parseInt(await page.locator('#rudder').innerText())).toBeGreaterThan(15);
  await pose(-0.28, 0, -0.10);
  await page.clock.runFor(750);
  expect(parseInt(await elevator.innerText())).toBeLessThan(-30);
  await pose(-0.03, 0, -0.10);
  await page.clock.runFor(750);
  await expect(elevator).toHaveText('0%');
});

test('setup draws each visible hand while only the left hand can identify or complete a pose', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  const pose = (offset: number, one: boolean) => page.evaluate(([s, one]) =>
    Reflect.get(window, 'setPose')(s, 0, one), [offset, one]);
  const hideLeft = () => page.evaluate(() => Reflect.get(window, 'setLeftVisible')(false));
  const handsInPreview = () => page.locator('#yoke-hands').evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const rgba = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
    const painted = [0, 0];
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i]! > 80 && Math.abs(rgba[i - 3]! - rgba[i - 1]!) > 30) painted[(Math.floor(i / 4) % width) < width / 2 ? 0 : 1]!++;
    }
    // CSS mirrors the raw canvas. The subject's left occupies the right half of its buffer.
    return { left: painted[1]! > 30, right: painted[0]! > 30 };
  });
  await pose(0, false);
  await hideLeft();
  await page.locator('#yoke-enable').click();
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  await page.clock.runFor(1200);
  const panel = page.locator('#yoke-panel');
  await expect(panel).toHaveAttribute('data-step', 'identify');
  expect(await handsInPreview()).toEqual({ left: false, right: true });
  await page.evaluate(() => Reflect.get(window, 'setShoulderY')(null));
  await pose(0, false);
  await page.clock.runFor(2800);
  await expect(panel).toHaveAttribute('data-step', 'neutral');
  await expect(page.locator('#yoke-message')).toContainText('左肩');
  await page.evaluate(() => Reflect.get(window, 'setShoulderY')(0.5));
  await page.clock.runFor(2200);
  await expect(panel).toHaveAttribute('data-step', 'up');
  expect(await handsInPreview()).toEqual({ left: true, right: true });
  await page.evaluate(() => {
    Reflect.get(window, 'setRightPose')(0.25, -0.65);
    Reflect.get(window, 'setLeftSize')(0.75);
  });
  await page.clock.runFor(2200);
  await expect(panel).toHaveAttribute('data-step', 'up');
  await pose(0.15, true);
  await page.clock.runFor(1400);
  expect(await handsInPreview()).toEqual({ left: true, right: false });
  await expect(panel).toHaveAttribute('data-step', 'down');
});

test('full-page guide accepts a late small lift without clicking retry and can be cancelled on a narrow screen', async ({ page, context }, info) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.getByRole('button', { name: '左手设定 · 启用摄像头' }).click();
  const panel = page.locator('#yoke-panel'), motion = page.locator('#guide-motion');
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  await page.clock.runFor(1000);
  await page.evaluate(() => Reflect.get(window, 'setPose')(0, 0, false));
  await page.clock.runFor(4100);
  await expect(panel).toHaveAttribute('data-step', 'up');
  await expect(page.locator('#guide-title')).toHaveText('抬高左手');
  const image = () => motion.evaluate((c: HTMLCanvasElement) => c.toDataURL());
  const before = await image();
  await page.clock.runFor(900);
  expect(await image()).not.toBe(before);
  await page.screenshot({ path: info.outputPath('up-guide.png') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 730 });
  // ResizeObserver is delivered by the browser independently of the synthetic camera clock.
  await expect.poll(() => motion.evaluate((c: HTMLCanvasElement) => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    return matchMedia('(prefers-reduced-motion: reduce)').matches && c.clientWidth < 250 &&
      c.width === Math.round(c.clientWidth * dpr) && c.height === Math.round(c.clientHeight * dpr);
  })).toBe(true);
  await page.clock.runFor(80);
  const still = await image();
  await page.clock.runFor(700);
  expect(await image()).toBe(still);
  const video = (await page.locator('.yoke-preview').boundingBox())!;
  expect((await motion.boundingBox())!.x).toBeGreaterThanOrEqual(video.x + video.width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('mobile-guide.png') });
  await page.clock.runFor(11000);
  await expect(page.locator('#yoke-capture')).toHaveText('重采这一步');
  await expect(page.locator('#yoke-capture')).toBeVisible();
  await expect(page.locator('#yoke-stage')).toHaveText('继续采集');
  await page.evaluate(() => Reflect.get(window, 'setPose')(0.025, 0, false));
  await page.clock.runFor(2500);
  await expect(panel).toHaveAttribute('data-step', 'down');
  await page.keyboard.press('Escape');
  await expect(page.locator('#scene')).toBeVisible();
  await expect(page.locator('#yoke-enable')).toBeFocused();
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  await expect(page.locator('#tick')).toHaveText('0');
});

test('noisy webcam holds calibrate and the applied elevator stays steady until the left hand deliberately moves', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.locator('#yoke-enable').click();
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  await page.clock.runFor(900);
  await page.evaluate(() => Reflect.get(window, 'setJitter')(0.10, 0.09));
  const pose = (s: number, a: number) => page.evaluate(([s, a]) => Reflect.get(window, 'setPose')(s, a, false), [s, a]);
  for (const [step, offset, angle] of [
    ['neutral', 0, 0], ['up', 0.18, 0], ['down', -0.18, 0],
    ['left', 0, 0.45], ['right', 0, -0.45],
  ] as const) {
    await expect(page.locator('#yoke-panel')).toHaveAttribute('data-step', step);
    await pose(offset, angle);
    await page.clock.runFor(3000);
  }
  await pose(0, 0);
  await page.clock.runFor(1800);
  await page.locator('#toggle').click();
  await page.clock.runFor(800);
  await expect(page.locator('#elevator')).toHaveText('0%');
  await expect(page.locator('#rudder')).toHaveText('0%');
  await pose(0.06, 0);
  await page.clock.runFor(1800);
  await expect(page.locator('#elevator')).toHaveText('0%');
  await pose(0.13, 0);
  await page.clock.runFor(1800);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  expect(parseInt((await page.locator('#elevator').textContent())!)).toBeGreaterThan(20);
  await pose(-0.30, 0);
  await page.clock.runFor(1800);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  expect(parseInt((await page.locator('#elevator').textContent())!)).toBeLessThan(-55);
});

test('keeps steering and pitching through repeated centering, missed detections and slow camera frames', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.locator('#yoke-enable').click();
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  await page.clock.runFor(1000);
  const pose = (height: number, tilt: number) => page.evaluate(([h, a]) =>
    Reflect.get(window, 'setPose')(h, a, false), [height, tilt]);
  for (const [height, tilt] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.45], [0, -0.45]] as const) {
    await pose(height, tilt);
    await page.clock.runFor(2500);
  }
  await page.locator('#toggle').click();
  const rudder = page.locator('#rudder'), elevator = page.locator('#elevator');
  for (const interval of [33, 160, 200]) {
    await page.evaluate(ms => Reflect.get(window, 'setFrameInterval')(ms), interval);
    await pose(0, -0.45);
    await page.clock.runFor(1400);
    expect(parseInt(await rudder.innerText())).toBeGreaterThan(22);
    await expect(page.locator('#yoke-turn')).toHaveText('右转');
    await pose(0, 0);
    await page.clock.runFor(1400);
    await expect(rudder).toHaveText('0%');
    await expect(page.locator('#yoke-turn')).toHaveText('回中');
    await page.evaluate(() => Reflect.get(window, 'setLeftVisible')(false));
    await page.clock.runFor(interval === 200 ? 800 : 210);
    await pose(0, 0.45);
    await page.clock.runFor(1400);
    expect(parseInt(await rudder.innerText())).toBeLessThan(-22);
    await expect(page.locator('#yoke-turn')).toHaveText('左转');
    await pose(0.31, 0);
    await page.clock.runFor(1400);
    expect(parseInt(await elevator.innerText())).toBeGreaterThan(40);
    await pose(-0.31, 0);
    await page.clock.runFor(1400);
    expect(parseInt(await elevator.innerText())).toBeLessThan(-40);
    await pose(0, 0);
    await page.clock.runFor(1400);
    await expect(elevator).toHaveText('0%');
    await expect(page.locator('#status')).toHaveText('仿真运行中');
  }
});

test('recognizes the four diagonals and applies both continuous controls without a separate mode', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.locator('#yoke-enable').click();
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  const pose = (height: number, tilt: number) => page.evaluate(([h, a]) =>
    Reflect.get(window, 'setPose')(h, a, true), [height, tilt]);
  await page.clock.runFor(1000);
  for (const [h, a] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.48], [0, -0.48]] as const) {
    await pose(h, a);
    await page.clock.runFor(2500);
  }
  await page.locator('#toggle').click();
  const label = page.locator('#yoke-turn');
  const check = async (height: number, tilt: number, direction: string, expectedPitch: number) => {
    await pose(height, tilt);
    await page.clock.runFor(1200);
    await expect(label).toBeVisible();
    await expect(label).toHaveText(direction);
    const pitch = parseInt(await page.locator('#elevator').innerText());
    const turn = parseInt(await page.locator('#rudder').innerText());
    expect(pitch).toBe(expectedPitch);
    return turn;
  };
  const left = await check(0.102, 0.22, '左上', 30);
  expect(left).toBeLessThan(-5);
  expect(await check(-0.144, 0.22, '左下', -60)).toBe(left);
  const right = await check(-0.144, -0.26, '右下', -60);
  expect(right).toBeGreaterThan(5);
  expect(await check(0.102, -0.26, '右上', 30)).toBe(right);
  // Change the magnitude inside one quadrant, then release each axis separately.
  expect(await check(0.123, -0.26, '右上', 45)).toBe(right);
  expect(await check(0.123, 0, '抬头', 45)).toBe(0);
  expect(await check(0, -0.26, '右转', 0)).toBe(right);
  expect(await check(0, 0, '回中', 0)).toBe(0);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
});

test('real worker keeps tracking across setup, start and successive flight inputs', async ({ page, context }) => {
  test.setTimeout(60000);
  await context.grantPermissions(['camera']);
  await installSyntheticHands(page, true);
  await page.goto('./');
  await page.locator('#yoke-enable').click();
  for (const [step, offset, angle] of [
    ['neutral', 0, 0], ['up', 0.025, 0.12], ['down', -0.025, 0],
    ['left', 0, 0.14], ['right', 0, -0.14],
  ] as const) {
    await expect(page.locator('#yoke-panel')).toHaveAttribute('data-step', step, { timeout: 15000 });
    await page.evaluate(([s, a]) => Reflect.get(window, 'setPose')(s, a, false), [offset, angle]);
  }
  await expect(page.locator('#scene')).toBeVisible();
  await page.evaluate(() => Reflect.get(window, 'setPose')(0, 0, false));
  await expect(page.locator('#toggle')).toBeEnabled();
  // Check fresh real inference replies across more than one camera watchdog interval.
  const start = await page.evaluate(() => performance.now());
  await page.waitForFunction((start) => Reflect.get(window, 'soakTiming').at(-1)?.returned > start + 5500, start);
  await expect(page.locator('#yoke-stage')).toHaveText('左手设定完成');
  await expect(page.locator('#tick')).toHaveText('0');
  await page.locator('#toggle').click();
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  const pose = (height: number, tilt: number) => page.evaluate(([h, a]) =>
    Reflect.get(window, 'setPose')(h, a, false), [height, tilt]);
  const rudder = page.locator('#rudder'), elevator = page.locator('#elevator');
  await pose(0, -0.18);
  await expect.poll(async () => parseInt(await rudder.innerText())).toBeGreaterThan(20);
  await pose(0, 0);
  await expect(rudder).toHaveText('0%');
  await pose(0, 0.18);
  await expect.poll(async () => parseInt(await rudder.innerText())).toBeLessThan(-20);
  await pose(0.30, 0);
  await expect.poll(async () => parseInt(await elevator.innerText())).toBeGreaterThan(35);
  await pose(-0.30, 0);
  await expect.poll(async () => parseInt(await elevator.innerText())).toBeLessThan(-35);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  await page.locator('#yoke-off').click();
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
    await expect(page.locator('#yoke-stage')).toHaveText('正在识别', { timeout: 20000 });
    const track = await page
      .locator('video')
      .evaluateHandle((v) => ((v as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0]!);
    await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('live');
    // Exercise the flight-reset lifecycle while the full-page guide owns the visible UI.
    if (i < 3) await page.locator('#reset').evaluate((node: HTMLButtonElement) => node.click());
    await page.locator('#yoke-off').click();
    await expect.poll(() => track.evaluate((t) => t.readyState)).toBe('ended');
    await track.dispose();
    await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  }
  for (const model of ['hand_landmarker.task', 'pose_landmarker_lite.task']) {
    expect([...paths].some(p => p.endsWith('/' + model))).toBe(true);
  }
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

test('changes language during calibration and diagonal flight without restarting the camera', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await installSyntheticHands(page);
  await page.goto('./');
  await page.locator('#yoke-enable').click();
  await expect(page.locator('#yoke-stage')).toHaveText('正在识别');
  await page.clock.runFor(1000);
  const panel = page.locator('#yoke-panel');
  await expect(panel).toHaveAttribute('data-step', 'neutral');
  const track = await page.locator('video').evaluateHandle(v => ((v as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0]!);
  await panel.getByRole('button', { name: 'English' }).click();
  await expect(panel).toHaveAttribute('data-step', 'neutral');
  await expect(page.locator('#guide-title')).toHaveText('Make a relaxed grip');
  await expect(page.locator('#guide-number')).toHaveText('Step 2 of 6');
  const pose = (h: number, a: number) => page.evaluate(([h, a]) => Reflect.get(window, 'setPose')(h, a, true), [h, a]);
  for (const [h, a] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.48], [0, -0.48]] as const) {
    await pose(h, a);
    await page.clock.runFor(2500);
  }
  await page.locator('#toggle').click();
  await pose(0.13, -0.25);
  await page.clock.runFor(1300);
  await expect(page.locator('#yoke-turn')).toHaveText('Up-right');
  await expect(page.locator('#yoke-message')).toHaveText('Left-hand control active');
  const elevator = await page.locator('#elevator').innerText();
  await page.locator('header').getByRole('button', { name: '中文' }).click();
  await page.clock.runFor(250);
  await expect(page.locator('#yoke-turn')).toHaveText('右上');
  await expect(page.locator('#elevator')).toHaveText(elevator);
  await expect(page.locator('#status')).toHaveText('仿真运行中');
  expect(await page.locator('video').evaluate((v, t) => ((v as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0] === t, track)).toBe(true);
  await track.dispose();
});
