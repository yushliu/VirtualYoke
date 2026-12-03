import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    advanceFlightFrames(count: number): void;
  }
}

// Feed wall-clock time through the production RAF/clock. The only flight commands
// come from the page's keyboard and pointer handlers. No snapshot or pose injection.
async function openFlight(page: Page) {
  await page.addInitScript(() => {
    let next = 0,
      now = 0;
    const frames = new Map<number, FrameRequestCallback>();
    window.requestAnimationFrame = (callback) => {
      frames.set(++next, callback);
      return next;
    };
    window.cancelAnimationFrame = (id) => {
      frames.delete(id);
    };
    Object.defineProperty(performance, 'now', { value: () => now });
    Object.assign(window, {
      advanceFlightFrames: (count: number) => {
        for (let i = 0; i < count; i++) {
          now += 1000 / 15;
          const batch = Array.from(frames.values());
          frames.clear();
          for (const cb of batch) cb(now);
        }
      },
    });
  });
  await page.goto('./');
  await advance(page, 60);
}
async function advance(page: Page, frames: number) {
  await page.evaluate((n) => window.advanceFlightFrames(n), frames);
}
async function clockedClick(page: Page, id: string) {
  // Playwright's pointer actionability waits for native animation frames.
  const box = await page.locator('#' + id).boundingBox();
  if (!box) throw Error('Missing ' + id);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
async function num(page: Page, id: string) {
  return Number(await page.locator('#' + id).textContent());
}
async function takeoff(page: Page) {
  await clockedClick(page, 'toggle');
  await page.keyboard.down('g');
  await page.keyboard.down('g');
  await page.keyboard.up('g');
  await page.keyboard.down('r');
  await advance(page, 45);
  await page.keyboard.up('r');
  await expect(page.locator('#rpm')).toHaveText('运转中');
  await expect(page.locator('#power')).toHaveText('100%');
  for (let n = 0; n < 80 && (await num(page, 'speed')) < 55; n++) await advance(page, 5);
  expect(await num(page, 'speed')).toBeGreaterThanOrEqual(55);
  await page.keyboard.down('s');
  for (let n = 0; n < 40 && (await page.locator('#contact').textContent()) !== '飞行中'; n++)
    await advance(page, 1);
  await expect(page.locator('#contact')).toHaveText('飞行中');
}

async function controls(page: Page) {
  return page.evaluate(() => {
    const read = (id: string) => Number(document.getElementById(id)!.textContent);
    return {
      alt: read('altitude'),
      vs: read('vertical'),
      roll: read('bank'),
      east: read('east'),
      speed: read('speed'),
      status: document.getElementById('status')!.textContent,
      contact: document.getElementById('contact')!.textContent,
    };
  });
}
test('T10/T15/T16 keyboard climb, descending approach, powered go-around, bank and crash reset', async ({
  page,
}, info) => {
  test.slow(); // Software WebGL can take longer to render an entire flight.
  await openFlight(page);
  await takeoff(page);
  await page.keyboard.up('s');
  async function climbTo(targetFeet: number) {
    let state = await controls(page),
      pull = false;
    for (let i = 0; i < 220 && state.alt < targetFeet && !state.status?.includes('终止'); i++) {
      const demand = state.vs < 2.6;
      if (demand !== pull) {
        if (demand) await page.keyboard.down('s');
        else await page.keyboard.up('s');
        pull = demand;
      }
      await advance(page, 2);
      state = await controls(page);
    }
    await page.keyboard.up('s');
    expect(state.alt).toBeGreaterThanOrEqual(targetFeet);
    return state;
  }
  await climbTo(270);
  await page.keyboard.down('f');
  await advance(page, 45);
  await page.keyboard.up('f');
  let approach = await controls(page);
  for (let i = 0; i < 130 && (approach.alt > 245 || approach.vs >= 0); i++) {
    await advance(page, 2);
    approach = await controls(page);
  }
  expect(approach.vs).toBeLessThan(0);
  expect(approach.contact).toBe('飞行中');
  await page.keyboard.down('r');
  await climbTo(310);
  await page.keyboard.up('r');
  await page.keyboard.down('d');
  await advance(page, 8);
  await page.keyboard.up('d');
  await advance(page, 8);
  expect(await num(page, 'bank')).toBeGreaterThan(8);
  expect(await num(page, 'heading')).toBeGreaterThan(90);
  await page.keyboard.press('2');
  await advance(page, 1);
  await page.screenshot({ path: info.outputPath('gf01-departure.png') });
  await page.keyboard.down('w');
  await advance(page, 360);
  await expect(page.locator('#status')).toContainText('终止');
  const frozen = await num(page, 'tick');
  const lastGood = await page.evaluate(() => localStorage.getItem('gestureflight.save.v1'));
  expect(lastGood).toBeTruthy();
  expect(JSON.parse(lastGood!).aircraft.tick).toBeLessThan(frozen);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  expect(await page.evaluate(() => localStorage.getItem('gestureflight.save.v1'))).toBe(lastGood);
  await advance(page, 30);
  expect(await num(page, 'tick')).toBe(frozen);
  await clockedClick(page, 'reset');
  await page.keyboard.up('w');
  await advance(page, 1);
  await expect(page.locator('#tick')).toHaveText('0');
  await expect(page.locator('#rpm')).toHaveText('已关闭');
  expect(await num(page, 'east')).toBe(-550);
  expect(await num(page, 'heading')).toBe(90);
});

test('T13/T17/T27 ground steering, slider and held pointer controls including cancellation', async ({
  page,
}) => {
  await openFlight(page);
  await clockedClick(page, 'toggle');
  await clockedClick(page, 'engine');
  for (const id of ['more', 'less']) {
    const b = (await page.locator('#' + id).boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await advance(page, 15);
    await page.mouse.up();
    const power = Number((await page.locator('#power').textContent())!.replace('%', ''));
    if (id === 'more') expect(power).toBeGreaterThan(28);
    else expect(power).toBeLessThan(1);
  }
  const range = page.locator('#throttle');
  await range.focus();
  await page.keyboard.press('End');
  await advance(page, 1);
  await expect(page.locator('#power')).toHaveText('100%');
  await page.keyboard.press('g');
  await advance(page, 25);
  await expect(page.locator('#rpm')).toHaveText('运转中');
  await page.locator('#scene').focus();
  await page.keyboard.down('e');
  await advance(page, 25);
  await page.keyboard.up('e');
  const right = await num(page, 'heading');
  expect(right).toBeGreaterThan(90);
  await page.keyboard.down('a');
  await advance(page, 30);
  await page.keyboard.up('a');
  expect(await num(page, 'heading')).toBeLessThan(right);
  const b = (await page.locator('#brake').boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await advance(page, 1);
  await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'true');
  await page.dispatchEvent('#brake', 'pointercancel');
  await advance(page, 1);
  await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'false');
  await page.mouse.up();
});
test('T05/T19 pilot eye, chase, mouse look returns after 3 s while paused and viewport resizes', async ({
  page,
}, info) => {
  await openFlight(page);
  const canvas = page.locator('#scene'),
    clip = (await canvas.boundingBox())!,
    view = () => page.screenshot({ clip });
  const before = await view();
  await page.screenshot({ path: info.outputPath('gf01-cockpit.png') });
  const b = (await canvas.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 110, b.y + b.height / 2 + 20);
  await page.mouse.up();
  await advance(page, 2);
  expect((await view()).equals(before)).toBe(false);
  await advance(page, 100);
  expect((await view()).equals(before)).toBe(true);
  await page.keyboard.press('2');
  await advance(page, 2);
  await expect(canvas).toHaveAttribute('data-view', 'chase');
  expect((await view()).equals(before)).toBe(false);
  await page.screenshot({ path: info.outputPath('gf01-chase.png') });
  await page.setViewportSize({ width: 1024, height: 768 });
  await advance(page, 2);
  expect((await canvas.boundingBox())!.width).toBeLessThan(b.width);
  for (const quality of ['Low', 'High', 'Medium']) {
    await page.locator('#quality').selectOption(quality, { force: true });
    await advance(page, 80);
    expect((await page.locator('#chunks').textContent())!.split(' / ')[2]).toBe('0');
    expect(await num(page, 'east')).toBe(-550);
  }
  await canvas.focus();
  await page.keyboard.press('1');
  await advance(page, 1);
  await expect(canvas).toHaveAttribute('data-view', 'cockpit');
  await expect(page.locator('#tick')).toHaveText('0');
});
test('T09/T14/T17/T27 keyboard departure, runway touchdown, physical brake and one-shot ignition', async ({
  page,
}) => {
  test.slow(); // Software WebGL can take longer to render an entire flight.
  await openFlight(page);
  await page.locator('#flight-log summary').evaluate((el) => (el as HTMLElement).click());
  await page.locator('#record').evaluate((el) => (el as HTMLButtonElement).click());
  await takeoff(page);
  await page.keyboard.up('s');
  await page.keyboard.down('f');
  await advance(page, 60);
  await page.keyboard.up('f');
  await expect(page.locator('#event')).toContainText('接地');
  await expect(page.locator('#event')).toContainText('GF01:09/27');
  await page.keyboard.down('b');
  await advance(page, 3);
  await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await advance(page, 1);
  await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.up('b');
  await page.keyboard.down('b');
  await advance(page, 150);
  await page.keyboard.up('b');
  await expect(page.locator('#contact')).toHaveText('停稳');
  await expect(page.locator('#speed')).toHaveText('0');
  await page.keyboard.press('g');
  await advance(page, 14);
  await expect(page.locator('#rpm')).toHaveText('已关闭');
  const notebook = await page.locator('#log-text').inputValue();
  for (const entry of ['Medium', 'Liftoff', 'Touchdown GF01:09/27', '跑道内 ≤1 kt', 'EngineStopped'])
    expect(notebook).toContain(entry);
  expect(await num(page, 'east')).toBeLessThan(600);
  await expect(page.locator('#debt')).toHaveText('0');
});

test('T19–T24/T27 live moving map, keyboard-only flight and airborne save/restore', async ({
  page,
  baseURL,
}, info) => {
  test.slow();
  const errors: string[] = [],
    forbidden: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.captureRequested = 'true';
      throw Error('Unexpected capture');
    };
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== new URL(baseURL!).origin || /\.(task|wasm|tflite)$/.test(url.pathname)) {
      forbidden.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  await openFlight(page);
  await expect(page.locator('#six-pack figure')).toHaveCount(6);
  await takeoff(page);
  await advance(page, 2);
  await expect(page.locator('#elevator')).toHaveText('100%');
  await page.keyboard.up('s');
  await page.keyboard.press('m');
  await expect(page.locator('#map')).toHaveClass(/expanded/);
  const marker = page.locator('#marker'),
    startX = Number(await marker.getAttribute('data-east'));
  const tick = await num(page, 'tick');
  await advance(page, 10);
  expect(await num(page, 'tick')).toBeGreaterThan(tick);
  expect(Number(await marker.getAttribute('data-east'))).toBeGreaterThan(startX + 8);
  await expect(marker).toHaveAttribute('style', /rotate\(/);
  expect(Math.abs(Number(await marker.getAttribute('data-east')) - (await num(page, 'east')))).toBeLessThan(
    0.1,
  );
  const b = (await page.locator('#map-base').boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.6);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.4 + 100, b.y + b.height * 0.6 + 25);
  await page.mouse.up();
  await expect(page.locator('#follow')).toHaveAttribute('aria-pressed', 'false');
  await advance(page, 1);
  const transform = await marker.getAttribute('style');
  await clockedClick(page, 'zoom-in');
  await advance(page, 1);
  expect(await marker.getAttribute('style')).not.toBe(transform);
  await clockedClick(page, 'follow');
  await page.keyboard.down('d');
  await advance(page, 3);
  await page.keyboard.up('d');
  expect(Number((await page.locator('#aileron').textContent())!.replace('%', ''))).toBeGreaterThan(75);
  await page.keyboard.press('p');
  const fixed = await num(page, 'tick'),
    pos = await marker.getAttribute('data-east');
  await advance(page, 75);
  expect(await num(page, 'tick')).toBe(fixed);
  expect(await marker.getAttribute('data-east')).toBe(pos);
  await page.screenshot({ path: info.outputPath('phase4-live-map.png') });
  await page.keyboard.press('m');
  await page.keyboard.press('2');
  await expect(page.locator('#six-pack')).toBeHidden();
  await page.locator('#quality').selectOption('Low', { force: true });
  await clockedClick(page, 'save');
  await expect(page.locator('#notice')).toContainText('已保存');
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('gestureflight.save.v1')!));
  expect(save.aircraft.contact).toBe('airborne');
  expect(save.aircraft.tick).toBe(fixed);
  expect(save.cameraMode).toBe('chase');
  await page.reload();
  await expect(page.locator('#continue')).toBeVisible();
  await clockedClick(page, 'continue');
  await advance(page, 30);
  expect(await num(page, 'tick')).toBe(fixed);
  expect(await num(page, 'east')).toBeCloseTo(save.aircraft.position.x, 1);
  expect(await num(page, 'vertical')).toBeCloseTo(save.aircraft.velocity.y, 2);
  await expect(page.locator('#scene')).toHaveAttribute('data-view', 'chase');
  await expect(page.locator('#quality')).toHaveValue('Low');
  await expect(page.locator('#power')).toHaveText('100%');
  await expect(page.locator('#rpm')).toHaveText('运转中');
  await expect(page.locator('#aileron')).toHaveText('0%');
  await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'false');
  await clockedClick(page, 'save');
  const again = await page.evaluate(() => JSON.parse(localStorage.getItem('gestureflight.save.v1')!));
  expect(again.worldSeed).toBe(save.worldSeed);
  expect(again.aircraft).toEqual({ ...save.aircraft, attitude: again.aircraft.attitude });
  for (const axis of ['x', 'y', 'z', 'w'])
    expect(again.aircraft.attitude[axis]).toBeCloseTo(save.aircraft.attitude[axis], 12);
  await page.locator('#scene').focus();
  await page.keyboard.down('a');
  await page.keyboard.press('p');
  await advance(page, 4);
  expect(await num(page, 'tick')).toBe(fixed);
  await page.keyboard.up('a');
  await page.keyboard.press('p');
  await advance(page, 4);
  expect(await num(page, 'tick')).toBeGreaterThan(fixed);
  expect(forbidden).toEqual([]);
  expect(errors).toEqual([]);
  await expect(page.locator('html')).not.toHaveAttribute('data-capture-requested', 'true');
});
