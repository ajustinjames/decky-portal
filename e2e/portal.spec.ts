import { expect, test } from '@playwright/test';

import {
  POSITIONS,
  SCREEN,
  STEAM_WINDOWS,
  boot,
  calls,
  contains,
  overlaps,
  pluginErrors,
  portalView,
  setWindow,
  unload,
  views,
} from './harness';

test.afterEach(async ({ page }, testInfo) => {
  await testInfo.attach('screen', { body: await page.screenshot(), contentType: 'image/png' });
  expect(await pluginErrors(page), 'errors from Portal or @decky/ui').toEqual([]);
});

test('loads into Steam and renders the QAM panel with real Steam components', async ({ page }) => {
  await boot(page);
  expect(await calls(page)).toEqual(
    expect.arrayContaining([
      { method: 'connect', args: [2, 'Portal'] },
      { method: 'addGlobalComponent', args: ['Portal'] },
    ]),
  );

  await setWindow(page, 'qam', true);
  const qam = page.locator('#qam');
  for (const label of [
    'Portal',
    'Address',
    'Expand',
    'Control Bar',
    'View',
    'Close',
    'Bookmarks',
  ]) {
    await expect(qam.getByText(label, { exact: true }).first()).toBeVisible();
  }
});

test('opening the QAM panel opens the view and loads the URL', async ({ page }) => {
  await boot(page);
  expect(await views(page)).toEqual([]);

  await setWindow(page, 'qam', true);
  const view = await portalView(page);
  expect(view).toMatchObject({ name: 'portal', visible: true, url: 'https://netflix.com' });
  expect(await calls(page)).toEqual(
    expect.arrayContaining([
      // Portal passes no options object (see portal-view.tsx).
      { method: 'CreateBrowserView', args: ['portal'] },
      // UIComposition.Notification, so the view can draw over a running game.
      { method: 'AddMinimumCompositionStateRequest', args: [1] },
      { method: 'LoadURL', args: ['https://netflix.com'] },
    ]),
  );
});

for (const [position, name] of POSITIONS.entries()) {
  test(`${name}: stays on screen and clear of the QAM, nav menu and keyboard`, async ({
    page,
  }, testInfo) => {
    await boot(page, { persisted: { position } });

    const check = async (label: string, avoid?: keyof typeof STEAM_WINDOWS) => {
      // Portal re-reads Steam's windows every 250ms; wait for it to settle.
      await expect
        .poll(
          async () => {
            const { bounds } = await portalView(page);
            return Boolean(
              bounds &&
              contains(SCREEN, bounds) &&
              !(avoid && overlaps(bounds, STEAM_WINDOWS[avoid])),
            );
          },
          { message: `${name} — ${label}`, timeout: 3_000 },
        )
        .toBe(true)
        .catch(async (error) => {
          await testInfo.attach(`${label}.png`, {
            body: await page.screenshot(),
            contentType: 'image/png',
          });
          throw error;
        });
    };

    await setWindow(page, 'qam', true);
    await check('QAM open', 'qam');
    await setWindow(page, 'qam', false);
    await check('QAM closed');

    await setWindow(page, 'nav', true);
    await check('nav menu open', 'nav');
    await setWindow(page, 'nav', false);

    await setWindow(page, 'keyboard', true);
    await check('keyboard open', 'keyboard');
  });
}

test('Expand fills the space beside the QAM', async ({ page }) => {
  await boot(page);
  await setWindow(page, 'qam', true);
  const picture = (await portalView(page)).bounds!;

  await page.locator('#qam').getByText('Expand', { exact: true }).click();
  await page.locator('#qam').getByText('ON', { exact: true }).first().click();

  await expect
    .poll(async () => (await views(page))[0].bounds!.width)
    .toBeGreaterThan(picture.width);
  const expanded = (await views(page))[0].bounds!;
  expect(contains(SCREEN, expanded)).toBe(true);
  expect(overlaps(expanded, STEAM_WINDOWS.qam)).toBe(false);
});

test('a persisted non-http URL never reaches the BrowserView', async ({ page }) => {
  await boot(page, { persisted: { url: 'javascript:alert(1)' } });
  await setWindow(page, 'qam', true);
  await portalView(page);
  const loaded = (await calls(page))
    .filter((c) => c.method === 'LoadURL')
    .map((c) => String(c.args[0]));
  expect(loaded.length).toBeGreaterThan(0);
  for (const url of loaded) expect(url).toMatch(/^https?:\/\//);
});

test('unloading the plugin destroys the view and removes the global component', async ({
  page,
}) => {
  await boot(page);
  await setWindow(page, 'qam', true);
  await portalView(page);

  await unload(page);
  await expect.poll(() => views(page)).toEqual([]);
  expect(await calls(page)).toEqual(
    expect.arrayContaining([
      { method: 'Destroy', args: [] },
      { method: 'removeGlobalComponent', args: ['Portal'] },
    ]),
  );
});
