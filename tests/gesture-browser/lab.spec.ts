import { expect, test } from '@playwright/test';

test('T28 T39 permission prompt rejection, explicit retry, keyboard fallback', async ({ page }) => {
  let requests = 0;
  page.on('request', (r) => {
    if (r.url().includes('/gesture-assets/')) requests++;
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async (c: MediaStreamConstraints) => {
        if (c.audio !== false) throw new Error('unexpected audio');
        throw new DOMException('Permission denied', 'NotAllowedError');
      },
    });
  });
  await page.goto('./');
  await expect(page.getByRole('status')).toHaveText('等待授权');
  expect(requests).toBe(0);
  await page.getByRole('button', { name: '启用本机摄像头' }).click();
  await expect(page.getByRole('status')).toContainText('拒绝或取消');
  await expect(page.getByRole('button', { name: '启用本机摄像头' })).toBeEnabled();
  await page.getByRole('link', { name: '键盘飞行' }).click();
  await expect(page.getByRole('button', { name: '开始仿真' })).toBeVisible();
  expect(requests).toBe(0);
});

test('T28 cancel while permission is pending releases late camera track', async ({ page }) => {
  await page.addInitScript(() => {
    const stream = document.createElement('canvas').captureStream();
    const getTrack = () => stream.getVideoTracks()[0]!.readyState;
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () =>
        new Promise((resolve) => {
          Object.assign(window, { allowLate: () => resolve(stream), getTrack });
        }),
    });
  });
  await page.goto('./');
  await page.getByRole('button', { name: '启用本机摄像头' }).click();
  await page.getByRole('button', { name: '关闭摄像头' }).click();
  await page.evaluate(() => Reflect.get(window, 'allowLate')());
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'getTrack')())).toBe('ended');
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
});

test('T28 T39 pinned real worker performs offline inference on synthetic camera and releases resources', async ({
  page,
  context,
}) => {
  const urls: string[] = [],
    methods: string[] = [],
    errors: string[] = [],
    outgoing: string[] = [];
  // BrowserContext sees requests originating in the dedicated worker as well.
  await context.route('**/*', (route) => {
    const url = route.request().url();
    urls.push(url);
    methods.push(route.request().method());
    return new URL(url).hostname === '127.0.0.1' ? route.continue() : route.abort();
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('websocket', (ws) => ws.on('framesent', (frame) => outgoing.push(String(frame.payload))));
  await context.grantPermissions(['camera']);
  await page.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const workers = new Set<Worker>(),
      NativeWorker = window.Worker;
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        workers.add(this);
      }
      override terminate() {
        workers.delete(this);
        super.terminate();
      }
    };
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async (c: MediaStreamConstraints) => {
        if (c.audio !== false) throw new Error('audio must be disabled');
        const stream = await get(c);
        Object.assign(window, {
          resourceState: () => ({
            workers: workers.size,
            live: stream.getTracks().filter((t) => t.readyState === 'live').length,
            audio: stream.getAudioTracks().length,
          }),
        });
        return stream;
      },
    });
  });
  await page.goto('./');
  expect(urls.some((u) => u.includes('/gesture-assets/'))).toBe(false);
  await page.getByRole('button', { name: '启用本机摄像头' }).click();
  await expect(page.getByRole('status')).toHaveText('识别就绪', { timeout: 25000 });
  await expect(page.locator('#readout')).toContainText('握持分数');
  await page.getByRole('button', { name: '生成数值报告' }).click();
  const report = JSON.parse(await page.locator('textarea').inputValue());
  expect(report.frames.received).toBeGreaterThan(0);
  expect(report.thresholds.sessionThresholds).toBe('INCOMPLETE');
  expect(await page.evaluate(() => Reflect.get(window, 'resourceState')())).toEqual({
    workers: 1,
    live: 1,
    audio: 0,
  });
  await page.getByRole('button', { name: '关闭摄像头' }).click();
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  expect(await page.evaluate(() => Reflect.get(window, 'resourceState')())).toEqual({
    workers: 0,
    live: 0,
    audio: 0,
  });
  expect(urls.some((u) => u.endsWith('.task'))).toBe(true);
  expect(urls.some((u) => u.endsWith('.wasm'))).toBe(true);
  expect(urls.every((u) => new URL(u).hostname === '127.0.0.1')).toBe(true);
  expect(methods.every((m) => m === 'GET')).toBe(true);
  expect(outgoing.filter((s) => s !== '{"type":"ping"}')).toEqual([]);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  expect(errors).toEqual([]);
});

test('T31 slow inference accepts one frame at a time and discards delayed results', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['camera']);
  await page.clock.install();
  await page.addInitScript(() => {
    class SlowWorker {
      onmessage: ((e: { data: object }) => void) | null = null;
      postMessage(d: {
        kind: string;
        epoch: number;
        seq: number;
        timestamp: number;
        frame?: ImageBitmap;
      }) {
        d.frame?.close();
        if (d.kind === 'init') this.onmessage?.({ data: { kind: 'ready', epoch: d.epoch } });
        else
          Object.assign(window, {
            reply: () => this.onmessage?.({ data: { ...d, kind: 'result', hands: [] } }),
          });
      }
      terminate() {}
    }
    Object.assign(window, { Worker: SlowWorker, createImageBitmap: async () => ({ close: () => {} }) });
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
      return window.setTimeout(() => cb(performance.now(), {} as VideoFrameCallbackMetadata), 33);
    };
    HTMLVideoElement.prototype.cancelVideoFrameCallback = clearTimeout;
  });
  await page.goto('./');
  await page.locator('#start').click();
  await expect(page.getByRole('status')).toHaveText('识别就绪');
  await page.clock.runFor(900);
  await page.evaluate(() => Reflect.get(window, 'reply')());
  await page.locator('#report').click();
  const { frames } = JSON.parse(await page.locator('#output').inputValue());
  expect(frames.sent).toBeLessThanOrEqual(2);
  expect(frames.dropped).toBeGreaterThan(10);
  expect(frames.received).toBe(0);
  expect(frames.stale).toBe(1);
  await page.locator('#stop').click();
  await page.evaluate(() => Reflect.get(window, 'reply')());
  await expect(page.getByRole('status')).toHaveText('摄像头已关闭');
  await expect(page.locator('#readout')).toHaveText('摄像头已关闭');
});

test('model failure is visible and releases the preview', async ({ page, context }) => {
  await context.grantPermissions(['camera']);
  await context.route('**/gesture-assets/hand_landmarker.task', (route) =>
    route.fulfill({ status: 503, body: 'unavailable' }),
  );
  await page.goto('./');
  await page.getByRole('button', { name: '启用本机摄像头' }).click();
  await expect(page.getByRole('status')).toContainText('失败', { timeout: 15000 });
  await expect(page.locator('video')).toHaveJSProperty('srcObject', null);
  await expect(page.getByRole('button', { name: '启用本机摄像头' })).toBeEnabled();
});
