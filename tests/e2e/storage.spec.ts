import { expect, test } from '@playwright/test';
import { SAVE_KEY, SETTINGS_KEY } from '../../src/storage/repository';

test('T24–T26 stationary save, settings, confirmed world reset and same seed continue', async ({ page }) => {
  await page.goto('./');
  await page.locator('#settings').click();
  await page.locator('#pref-quality').selectOption('High');
  await page.locator('#mute').check();
  await page.locator('#volume').fill('38');
  page.once('dialog', (d) => d.dismiss());
  await page.locator('#new-world').click();
  await expect(page.locator('#seed')).toHaveText('47922');
  page.once('dialog', (d) => d.accept());
  await page.locator('#new-world').click();
  const seed = Number(await page.locator('#seed').textContent());
  expect(seed).not.toBe(47922);
  await page.locator('#save').click();
  const save = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), SAVE_KEY);
  expect(save.aircraft.contact).toBe('parked');
  expect(save.worldSeed).toBe(String(seed));
  expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!).volume, SETTINGS_KEY)).toBe(0.38);
  await page.reload();
  await page.locator('#continue').click();
  await expect(page.locator('#toggle')).toHaveText('继续仿真');
  await expect(page.locator('#quality')).toHaveValue('High');
  await expect(page.locator('#tick')).toHaveText('0');
  await page.locator('#settings').click();
  await expect(page.locator('#seed')).toHaveText(String(seed));
  await expect(page.locator('#mute')).toBeChecked();
});
test('T23 audio unavailable on first activation, explicit retry keeps the flight running', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const NativeAudio = window.AudioContext;
    let blocked = true;
    class TestAudio extends NativeAudio {
      constructor() {
        if (blocked) {
          blocked = false;
          throw new DOMException('Audio blocked', 'NotAllowedError');
        }
        super();
      }
    }
    window.AudioContext = TestAudio;
  });
  await page.goto('./');
  await page.locator('#toggle').click();
  await expect(page.locator('#enable-audio')).toBeVisible();
  await page.locator('#enable-audio').click();
  await expect(page.locator('#enable-audio')).toBeHidden();
  await expect(page.locator('#status')).toHaveText('仿真运行中');
});
for (const kind of ['corrupt', 'version', 'generator', 'blocked', 'quota'] as const) {
  test('T25 keyboard recovery from ' + kind, async ({ page }) => {
    await page.addInitScript(
      ({ kind, key }) => {
        if (kind === 'blocked')
          Object.defineProperty(window, 'localStorage', {
            get() {
              throw new DOMException('Access denied', 'SecurityError');
            },
          });
        else if (kind === 'quota')
          Storage.prototype.setItem = () => {
            throw new DOMException('Quota', 'QuotaExceededError');
          };
        else
          localStorage.setItem(
            key,
            kind === 'corrupt'
              ? '{'
              : JSON.stringify({ schemaVersion: kind === 'version' ? 17 : 1, generatorVersion: 22 }),
          );
      },
      { kind, key: SAVE_KEY },
    );
    await page.goto('./');
    if (kind !== 'quota') await expect(page.locator('#notice')).toContainText('存档无法读取');
    await expect(page.locator('#continue')).toBeHidden();
    await page.locator('#toggle').click();
    await expect.poll(async () => Number(await page.locator('#tick').textContent())).toBeGreaterThan(0);
    if (kind === 'blocked' || kind === 'quota') {
      await page.locator('#toggle').click();
      await page.locator('#save').click();
      await expect(page.locator('#notice')).toContainText('未能保存');
    }
  });
}
