/* global document, window, navigator, localStorage, sessionStorage, indexedDB, URL, console, process */
// Run against the local AI build. Chromium's animated test pattern contains no hands.
import { chromium } from '@playwright/test';
import { realpath, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
const url = new URL(process.argv[2] ?? 'http://127.0.0.1:4194/gestureflight/');
if (url.hostname !== '127.0.0.1') throw Error('Expected loopback preview');
const root = await realpath('.');
const out = await realpath('docs/verification');
if (!out.startsWith(root + sep)) throw Error('Evidence path');
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-fake-device-for-media-stream', '--enable-unsafe-swiftshader'],
});
try {
  const ctx = await browser.newContext({ permissions: ['camera'], viewport: { width: 1280, height: 720 } });
  const forbidden = [],
    errors = [],
    paths = new Set(),
    snapshots = [];
  await ctx.route('**/*', (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin !== url.origin || req.method() !== 'GET') {
      forbidden.push(req.method() + ' ' + u.origin);
      return route.abort();
    }
    paths.add(u.pathname);
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('websocket', () => forbidden.push('WebSocket'));
  await page.addInitScript(() => {
    const workers = new Set(),
      tracks = new Set();
    let pending = 0,
      peakPending = 0,
      received = 0,
      microphoneRequests = 0;
    const Native = window.Worker;
    window.Worker = class extends Native {
      busy = false;
      constructor(...args) {
        super(...args);
        workers.add(this);
        this.addEventListener('message', ({ data }) => {
          if (data.kind === 'result') {
            received++;
            if (this.busy) pending--;
            this.busy = false;
          }
        });
      }
      postMessage(data, transfer) {
        if (data.kind === 'frame') {
          this.busy = true;
          peakPending = Math.max(++pending, peakPending);
        }
        super.postMessage(data, transfer);
      }
      terminate() {
        if (this.busy) pending--;
        this.busy = false;
        workers.delete(this);
        super.terminate();
      }
    };
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints.audio !== false) {
        microphoneRequests++;
        throw Error('Unexpected audio');
      }
      const stream = await get(constraints);
      for (const track of stream.getTracks()) tracks.add(track);
      return stream;
    };
    window.visionCounts = () => ({
      workers: workers.size,
      tracks: [...tracks].filter((t) => t.readyState === 'live').length,
      pending,
      peakPending,
      received,
      microphoneRequests,
    });
  });
  const counts = () => page.evaluate(() => window.visionCounts());
  const startCamera = async () => {
    const before = (await counts()).received;
    await page.locator('#yoke-enable').click();
    await page.waitForFunction((n) => window.visionCounts().received > n + 3, before, { timeout: 30000 });
  };
  await page.goto(url.href);
  await page.locator('#performance summary').click();
  await page.locator('#perf-toggle').click();
  await startCamera();
  const start = Date.now();
  const stopped = async (name) => {
    const sample = { name, elapsedS: (Date.now() - start) / 1000, ...(await counts()) };
    snapshots.push(sample);
    if (sample.tracks || sample.workers || sample.pending)
      throw Error('Release failed ' + JSON.stringify(sample));
  };
  for (let i = 0; i < 5; i++) {
    await wait(7000);
    await page.locator('#yoke-off').click();
    await stopped('off ' + (i + 1));
    await startCamera();
    if (i < 3) {
      // The cockpit controls are hidden during setup. Exercise the same reset handler.
      await page.locator('#reset').evaluate((button) => button.click());
      await page.locator('#yoke-off').click();
      await stopped('reset ' + (i + 1));
      await startCamera();
    }
  }
  while (Date.now() - start < 931000) {
    snapshots.push({ name: 'tracking', elapsedS: (Date.now() - start) / 1000, ...(await counts()) });
    await wait(Math.min(60000, Math.max(1, 931000 - (Date.now() - start))));
  }
  await page.waitForFunction(() => !document.getElementById('perf-output').hidden);
  const measurement = JSON.parse(await page.locator('#perf-output').inputValue());
  await page.locator('#yoke-off').click();
  await stopped('final off');
  const storage = await page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    indexedDB: (await indexedDB.databases()).map((x) => x.name),
  }));
  const evidence = {
    date: new Date().toISOString(),
    workload:
      'production static AI, real CPU inference, synthetic camera test pattern, calibration screen; zero valid hands',
    browser: browser.version(),
    elapsedS: (Date.now() - start) / 1000,
    paths: [...paths],
    forbidden,
    errors,
    storage,
    snapshots,
    measurement,
  };
  const output = resolve(out, 'vision-soak-' + evidence.date.replace(/[:.]/g, '-') + '.json');
  await writeFile(output, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
  console.log(output);
  console.log('Final counts', snapshots.at(-1), 'timing', measurement.wallMeasuredS);
  if (
    forbidden.length ||
    errors.length ||
    snapshots.at(-1).peakPending > 1 ||
    snapshots.at(-1).microphoneRequests ||
    measurement.wallMeasuredS < 900
  )
    process.exitCode = 1;
} finally {
  await browser.close();
}
