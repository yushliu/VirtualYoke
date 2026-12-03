import { expect, test } from '@playwright/test';

// Only the worker results and camera clock are synthetic. Drive the actual diagnostic controls.
test('T29–T31 left-hand identification, mirror display, calibration failure and retry, reports', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await page.addInitScript(() => {
    let scale = 1,
      angle = 0,
      single = true;
    Object.assign(window, {
      setPose: (s: number, a: number, one: boolean) => {
        scale = s;
        angle = a;
        single = one;
      },
    });
    const hand = (side: number) => {
      const x = 0.5 + side * 0.19 * scale * Math.cos(angle),
        y = 0.5 - side * 0.19 * (640 / 480) * scale * Math.sin(angle);
      const points = Array.from({ length: 21 }, (_, i) => {
        const j = i ? Math.floor((i - 1) / 4) : 2,
          k = i ? (i - 1) % 4 : 0;
        return { x: 1 - (x + (j - 2) * 0.021 * scale), y: y + (i ? -0.02 * k : 0.09) * scale, z: 0 };
      });
      const world = points.map((p) => ({ ...p }));
      for (const mcp of [5, 9, 13, 17]) {
        const p = world[mcp]!;
        world[mcp + 1] = { ...p, y: p.y - 0.03 };
        world[mcp + 3] = { ...p, y: p.y + 0.01, z: 0.015 };
      }
      return { label: side < 0 ? 'Right' : 'Left', score: 0.98, points, world };
    };
    class SyntheticWorker {
      onmessage: ((e: { data: object }) => void) | null = null;
      postMessage(d: {
        kind: string;
        epoch: number;
        seq: number;
        timestamp: number;
        frame?: ImageBitmap;
      }) {
        d.frame?.close();
        const reply =
          d.kind === 'init'
            ? { kind: 'ready', epoch: d.epoch }
            : {
                kind: 'result',
                epoch: d.epoch,
                seq: d.seq,
                timestamp: d.timestamp,
                hands: single ? [hand(-1)] : [hand(1), hand(-1)],
              };
        this.onmessage?.({ data: reply });
      }
      terminate() {}
    }
    Object.assign(window, {
      Worker: SyntheticWorker,
      createImageBitmap: async () => ({ close: () => {} }),
    });
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
      return window.setTimeout(() => cb(performance.now(), {} as VideoFrameCallbackMetadata), 33);
    };
    HTMLVideoElement.prototype.cancelVideoFrameCallback = clearTimeout;
  });
  await page.goto('./');
  await page.locator('#start').click();
  await expect(page.getByRole('status')).toHaveText('识别就绪');
  await page.locator('#identify').click();
  await page.clock.runFor(2300);
  await expect(page.locator('#collect')).toBeEnabled();
  const pose = async (scale: number, angle: number) =>
    page.evaluate(([s, a]) => Reflect.get(window, 'setPose')(s, a, false), [scale, angle]);
  const capture = async (s: number, a: number, ms: number) => {
    await pose(s, a);
    await page.locator('#collect').click();
    await page.clock.runFor(ms);
  };
  await capture(1, 0, 4300);
  await expect(page.locator('#collect')).toContainText('后拉');
  await capture(0.95, 0, 3300);
  await expect(page.locator('#progress')).toContainText('不足 15%');
  await capture(0.8, 0, 3300);
  await capture(1.23, 0, 3300);
  await capture(1, 0.5, 3300);
  await capture(1, -0.51, 3300);
  await expect(page.locator('#run')).toBeEnabled();
  await pose(1, 0);
  await page.clock.runFor(1000);
  await expect(page.locator('#readout')).toContainText('ENGAGED');
  await pose(0.8, -0.51);
  await page.clock.runFor(900);
  const axes = (await page.locator('#readout').innerText()).split('\n').slice(2, 4);
  expect(axes).toEqual(['滚转  原始 1.00  滤波 1.00', '俯仰  原始 1.00  滤波 1.00']);
  await page.locator('#mirror').uncheck();
  await page.clock.runFor(100);
  expect((await page.locator('#readout').innerText()).split('\n').slice(2, 4)).toEqual(axes);
  await page.locator('#condition').fill('synthetic test');
  await pose(1, 0);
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
