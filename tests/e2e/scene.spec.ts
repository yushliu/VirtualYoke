import { expect, test } from '@playwright/test';

test('loads the local production scene under a static subpath', async ({ page, baseURL }) => {
  const external: string[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.captureRequested = 'true';
      throw new Error('Unexpected device access in the workbench');
    };
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL!).origin) return route.continue();
    external.push(url.href);
    return route.abort();
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'GestureFlight' })).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('场景就绪');
  expect(await page.locator('#scene').evaluate(canvas =>
    canvas instanceof HTMLCanvasElement ? canvas.getContext('webgl2')?.drawingBufferWidth ?? 0 : 0)).toBeGreaterThan(0);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  await expect(page.locator('html')).not.toHaveAttribute('data-capture-requested', 'true');
});
