/* global document, window, performance, KeyboardEvent, navigator, WebGLRenderingContext, URL, console, process */
// Test-only flight workload. Native RAF and production controls; never loaded by the app.
import { chromium } from '@playwright/test';
import { installSyntheticHands } from '../tests/syntheticHands.ts';
import { preview } from 'vite';
import { writeFile, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const root = await realpath('.');
const ai = process.argv.includes('--ai');
const port = Number(process.env.SOAK_PORT ?? (ai ? 4198 : 4197));
const scenario = ai ? 'ai-fixture' : 'keyboard-final';
const evidenceDir = await realpath(resolve(root, 'docs/verification'));
if (!evidenceDir.startsWith(root + sep))
  throw Error('Evidence path');
const server = await preview({
  base: '/gestureflight/',
  preview: { host: '127.0.0.1', port, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({
    channel: 'chromium',
    args: ['--enable-unsafe-swiftshader', ...(ai ? ['--use-fake-device-for-media-stream'] : [])],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const origin = 'http://127.0.0.1:' + port;
  const requests = [],
    errors = [];
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    requests.push({
      method: route.request().method(),
      path: url.origin === origin ? url.pathname : 'EXTERNAL',
    });
    return url.origin === origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (msg.text().startsWith('Soak ')) console.log(msg.text());
  });
  if (ai) {
    await context.grantPermissions(['camera']);
    await installSyntheticHands(page, true);
  }
  await page.goto(origin + '/gestureflight/');
  if (ai) {
    await page.locator('#yoke-enable').click();
    const capture = page.locator('#yoke-capture');
    await capture.click();
    await page.waitForFunction(() =>
      document.getElementById('yoke-capture').textContent.includes('水平中立'),
    );
    for (const [scale, angle, next] of [
      [1, 0, '向身体后拉'],
      [0.8, 0, '向摄像头前推'],
      [1.23, 0, '向左转'],
      [1, 0.5, '向右转'],
      [1, -0.5, '校准完成'],
    ]) {
      await page.evaluate(([s, a]) => window.setPose(s, a, false), [scale, angle]);
      await capture.click();
      await page.waitForFunction(
        (n) => document.getElementById('yoke-capture').textContent.includes(n),
        next,
      );
    }
    await page.evaluate(() => window.setPose(1, 0, false));
  }
  await page.locator('#toggle').click();
  await page.keyboard.press('g');
  await page.keyboard.down('r');
  const result = await page.evaluate(async (ai) => {
    const el = (id) => document.getElementById(id);
    const read = (id) => Number(el(id).textContent);
    const gl = el('scene').getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = debug
      ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(WebGLRenderingContext.RENDERER);
    const held = new Set();
    const key = (code, down) => {
      if (held.has(code) === down) return;
      if (down) held.add(code);
      else held.delete(code);
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }));
    };
    const minute = [],
      intervals = [];
    const start = performance.now();
    let warm,
      tick0,
      debt0,
      last,
      nextMinute = 60,
      pendingMap = 0,
      peakChunks = 0,
      peakVertices = 0,
      activeMs = 0;
    let takeoff = false;
    const warmupPauses = [];
    let pauseAt;
    return new Promise((resolveRun) => {
      function frame(now) {
        const airborne = el('contact').textContent === '飞行中';
        const status = el('status').textContent;
        if (ai && !takeoff && !airborne && status === '已暂停' && warmupPauses.length < 3) {
          if (pauseAt === undefined) {
            pauseAt = now;
            console.log(
              'Soak ground pause ' +
                JSON.stringify({
                  wall: now,
                  message: el('notice').textContent,
                  latest: window.soakTiming.slice(-6),
                }),
            );
          }
          window.setPose(1, 0, false);
          if (!el('toggle').disabled) {
            warmupPauses.push({ wall: now, waitMs: now - pauseAt, reason: el('notice').textContent });
            pauseAt = undefined;
            el('toggle').click();
            key('KeyR', false);
            key('KeyR', true);
          }
          if (now - start < 120000) {
            window.requestAnimationFrame(frame);
            return;
          }
        }
        if (airborne && read('altitude') >= 250) takeoff = true;
        // Cruise climb via the same keyboard events as the operator. No state or clock overrides.
        if (ai) {
          const pitch = airborne
            ? Math.max(-0.35, Math.min(0.65, 0.15 + 0.055 * (8 - read('pitch'))))
            : read('speed') >= 55
              ? 0.9
              : 0;
          const deflection = pitch === 0 ? 0 : 0.08 + 0.92 * Math.abs(pitch);
          window.setPose(Math.pow(pitch >= 0 ? 0.8 : 1.23, deflection), 0, false);
        } else {
          key('KeyS', !airborne ? read('speed') >= 55 : read('pitch') < 7.7);
          key('KeyW', airborne && read('pitch') > 8.3);
        }
        if (takeoff && warm === undefined) {
          warm = now;
          el('perf-toggle').click();
        }
        const measuring = warm !== undefined && now - warm >= 30000;
        if (measuring && tick0 === undefined) {
          tick0 = read('tick');
          debt0 = read('debt');
        }
        const elapsed = measuring ? (now - warm - 30000) / 1000 : 0;
        if (measuring && last !== undefined) {
          intervals.push(now - last);
          if (airborne && status === '仿真运行中') activeMs += now - last;
        }
        if (measuring) last = now;
        if (elapsed >= nextMinute) {
          const [chunks, vertices, queued] = el('chunks').textContent.split(' / ').map(Number);
          minute.push({
            seconds: Math.round(elapsed),
            tick: read('tick'),
            chunks,
            vertices,
            queued,
            debtMs: read('debt'),
            eastM: read('east'),
            altitudeFt: read('altitude'),
            status,
          });
          console.log('Soak ' + JSON.stringify(minute.at(-1)));
          nextMinute += 60;
        }
        if (measuring) {
          const [chunks, vertices] = el('chunks').textContent.split(' / ').map(Number);
          peakChunks = Math.max(chunks, peakChunks);
          peakVertices = Math.max(vertices, peakVertices);
          if (pendingMap < 4 && elapsed > [60, 90, 420, 450][pendingMap]) {
            el('expand-map').click();
            pendingMap++;
          }
        }
        const interrupted =
          status !== '仿真运行中' || (takeoff && !airborne) || (!takeoff && now - start > 120000);
        if (elapsed >= 900 || interrupted) {
          intervals.sort((a, b) => a - b);
          const at = (p) => intervals[Math.max(0, Math.ceil(intervals.length * p) - 1)];
          resolveRun({
            complete: elapsed >= 900 && !interrupted,
            status,
            notice: el('notice').textContent,
            tracking: el('yoke-message').textContent,
            lastEvent: el('event').textContent,
            videoBox: el('yoke-video').getBoundingClientRect().toJSON(),
            visibility: document.visibilityState,
            wallElapsedS: (now - start) / 1000,
            warmupPauses,
            lastTimings: ai && !(elapsed >= 900) ? window.soakTiming : undefined,
            gpu,
            viewport: [window.innerWidth, window.innerHeight],
            userAgent: navigator.userAgent,
            quality: el('quality').value,
            seed: el('seed').textContent,
            warmupAirborneS: Math.min(30, (now - (warm ?? now)) / 1000),
            measuredS: elapsed,
            airborneRunningS: activeMs / 1000,
            frames: intervals.length,
            medianFps: intervals.length ? 1000 / at(0.5) : null,
            onePercentLowFps: intervals.length ? 1000 / at(0.99) : null,
            maxFrameMs: at(1),
            framesAbove100ms: intervals.filter((x) => x > 100).length,
            tickDelta: read('tick') - (tick0 ?? 0),
            droppedDebtMs: read('debt') - (debt0 ?? 0),
            peakChunks,
            peakVertices,
            mapToggles: pendingMap,
            minute,
          });
        } else window.requestAnimationFrame(frame);
      }
      window.requestAnimationFrame(frame);
    });
  }, ai);
  let onBoard = null;
  if (result.complete) {
    await page.waitForFunction(() => !document.getElementById('perf-output').hidden);
    onBoard = JSON.parse(await page.locator('#perf-output').inputValue());
  }
  const evidence = {
    onBoard,
    startedBuild: process.env.SOAK_BUILD,
    date: new Date().toISOString(),
    workload: ai
      ? 'Real worker CPU inference on hand-free synthetic video. Test fixture substitutes two-hand detections AFTER each inference; real calibration, routing, physical ticks, clocks. No physical operator.'
      : 'automated keyboard only, no inference',
    hardwareInventory: 'CPU/RAM not collected; GPU as reported by the browser',
    browser: browser.version(),
    requests,
    errors,
    ...result,
  };
  const outcome = evidence.complete ? 'complete' : 'interrupted';
  const timestamp = evidence.date.replace(/[:.]/g, '-');
  const output = resolve(evidenceDir, scenario + '-' + outcome + '-' + timestamp + '.json');
  await writeFile(output, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
  console.log(output, result.complete, result.status);
  if (!result.complete) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
