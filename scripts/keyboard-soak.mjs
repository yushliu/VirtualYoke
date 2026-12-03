/* global document, window, performance, KeyboardEvent, navigator, WebGLRenderingContext, URL, console, process */
// Test-only keyboard workload. Native RAF and production controls; never loaded by the app.
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { writeFile, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

const root = await realpath('.');
const dest = resolve(root, 'docs/verification/keyboard-final-soak.json');
if (!(await realpath(resolve(root, 'docs/verification'))).startsWith(root + sep))
  throw Error('Evidence path');
const server = await preview({
  base: '/gestureflight/',
  preview: { host: '127.0.0.1', port: 4197, strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({ channel: 'chromium', args: ['--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const origin = 'http://127.0.0.1:4197';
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
  await page.goto(origin + '/gestureflight/');
  await page.locator('#toggle').click();
  await page.keyboard.press('g');
  await page.keyboard.down('r');
  const result = await page.evaluate(async () => {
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
    return new Promise((resolveRun) => {
      function frame(now) {
        const airborne = el('contact').textContent === '飞行中';
        const status = el('status').textContent;
        if (airborne && read('altitude') >= 250) takeoff = true;
        // Cruise climb via the same keyboard events as the operator. No state or clock overrides.
        key('KeyS', !airborne ? read('speed') >= 55 : read('pitch') < 7.7);
        key('KeyW', airborne && read('pitch') > 8.3);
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
  });
  let onBoard = null;
  if (result.complete) {
    await page.waitForFunction(() => !document.getElementById('perf-output').hidden);
    onBoard = JSON.parse(await page.locator('#perf-output').inputValue());
  }
  const evidence = {
    onBoard,
    startedBuild: process.env.SOAK_BUILD,
    date: new Date().toISOString(),
    workload: 'automated keyboard only, no inference',
    hardwareInventory: 'operator supplied separately',
    browser: browser.version(),
    requests,
    errors,
    ...result,
  };
  const output = evidence.complete ? dest : resolve(root, '.npm-cache/keyboard-soak-interrupted.json');
  await writeFile(output, JSON.stringify(evidence, null, 2) + '\n', { flag: 'w' });
  console.log(output, result.complete, result.status);
  if (!result.complete) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
