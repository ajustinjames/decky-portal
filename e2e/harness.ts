import { expect, type Page } from '@playwright/test';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewState {
  name: string;
  visible: boolean;
  bounds: Rect | null;
  url: string | null;
}

export type SteamWindow = 'nav' | 'qam' | 'keyboard';

export const SCREEN = { x: 0, y: 0, width: 854, height: 534 };

/** Approximate Deck window bounds, mirrored from harness/fakes/steam-windows.js. */
export const STEAM_WINDOWS: Record<SteamWindow, Rect> = {
  nav: { x: 0, y: 0, width: 260, height: 534 },
  qam: { x: 524, y: 0, width: 330, height: 534 },
  keyboard: { x: 0, y: 294, width: 854, height: 240 },
};

// Position enum from src/lib/util.ts.
export const POSITIONS = [
  'Top',
  'TopRight',
  'Right',
  'BottomRight',
  'Bottom',
  'BottomLeft',
  'Left',
  'TopLeft',
] as const;

interface BootOptions {
  /** Persisted Portal state to seed localStorage with (same shape as PORTAL_STORAGE_KEY). */
  persisted?: Record<string, unknown>;
}

/**
 * Stands in for Decky's backend, which reads a Steam module's private scope over the DevTools
 * protocol (decky-loader backend/decky_loader/injector.py, get_module_scope).
 */
const installScopeResolver = async (page: Page) => {
  const cdp = await page.context().newCDPSession(page);
  const properties = (objectId: string) => cdp.send('Runtime.getProperties', { objectId });

  await page.exposeFunction('__harnessResolveScope', async (id: number) => {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `_deckyModuleResolverInternals.scopedObjects.get(${id})`,
    });
    const { internalProperties } = await properties(result.objectId!);
    const scopes = internalProperties?.find(({ name }) => name === '[[Scopes]]');
    if (!scopes?.value?.objectId) return;
    const scopeList = (await properties(scopes.value.objectId)).result;
    const scope = scopeList.find(({ value }) => value?.description === 'Module');
    if (!scope?.value?.objectId) return;
    await cdp.send('Runtime.callFunctionOn', {
      objectId: result.objectId,
      functionDeclaration:
        'function (id, scope) { _deckyModuleResolverInternals.scopes.set(id, scope); }',
      arguments: [{ value: id }, { objectId: scope.value.objectId }],
    });
  });
};

/** Boot the harness with the built plugin loaded and wait until it is ready. */
export const boot = async (page: Page, { persisted }: BootOptions = {}) => {
  if (persisted) {
    await page.addInitScript((value) => {
      localStorage.setItem('portal', JSON.stringify(value));
    }, persisted);
  }
  await installScopeResolver(page);
  await page.goto('/__harness/');
  await page.waitForFunction(
    () => {
      const status = (window as unknown as { __harness?: { status: string } }).__harness?.status;
      return status === 'ready' || status?.startsWith('failed');
    },
    null,
    { timeout: 45_000 },
  );
  const status = await page.evaluate(
    () => (window as unknown as { __harness: { status: string } }).__harness.status,
  );
  expect(status, 'harness boot').toBe('ready');
};

type HarnessWindow = {
  __harness: {
    pluginErrors: string[];
    calls: { method: string; args: unknown[] }[];
    api: { setWindow(key: SteamWindow, open: boolean): void; views(): ViewState[]; unload(): void };
  };
};

export const setWindow = (page: Page, key: SteamWindow, open: boolean) =>
  page.evaluate(([k, o]) => (window as unknown as HarnessWindow).__harness.api.setWindow(k, o), [
    key,
    open,
  ] as const);

export const views = (page: Page) =>
  page.evaluate(() => (window as unknown as HarnessWindow).__harness.api.views());

export const calls = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as HarnessWindow).__harness.calls.map(({ method, args }) => ({
      method,
      args,
    })),
  );

export const pluginErrors = (page: Page) =>
  page.evaluate(() => (window as unknown as HarnessWindow).__harness.pluginErrors);

export const unload = (page: Page) =>
  page.evaluate(() => (window as unknown as HarnessWindow).__harness.api.unload());

/** The single BrowserView Portal creates, once it has bounds. Portal polls Steam UI every 250ms. */
export const portalView = async (page: Page) => {
  await expect.poll(async () => (await views(page))[0]?.bounds ?? null).not.toBeNull();
  return (await views(page))[0];
};

export const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width + 0.5 &&
  inner.y + inner.height <= outer.y + outer.height + 0.5;

export const round = (r: Rect): Rect => ({
  x: Math.round(r.x * 100) / 100,
  y: Math.round(r.y * 100) / 100,
  width: Math.round(r.width * 100) / 100,
  height: Math.round(r.height * 100) / 100,
});

export const sameRect = (a: Rect, b: Rect) => JSON.stringify(round(a)) === JSON.stringify(round(b));

/**
 * Where a Picture-mode view should settle, worked out independently of Portal: the screen minus
 * the nav menu (left), QAM (right) and keyboard (bottom), inset by the margin, with a
 * 40%-of-screen-width, 1:1.85 picture placed by position. Indexes follow Position in util.ts.
 */
export const expectedPicture = (
  position: number,
  open: SteamWindow[],
  { margin, size }: { margin: number; size: number },
): Rect => {
  let left = 0;
  let right = SCREEN.width;
  let bottom = SCREEN.height;
  if (open.includes('nav')) left = STEAM_WINDOWS.nav.x + STEAM_WINDOWS.nav.width;
  if (open.includes('qam')) right = STEAM_WINDOWS.qam.x;
  if (open.includes('keyboard')) bottom = STEAM_WINDOWS.keyboard.y;

  const area = {
    x: left + margin,
    y: margin,
    width: right - left - margin * 2,
    height: bottom - margin * 2,
  };
  const width = SCREEN.width * 0.4 * size;
  const height = (SCREEN.width * 0.4 * size) / 1.85;

  const name = POSITIONS[position];
  const x = name.endsWith('Right')
    ? area.x + area.width - width
    : name === 'Top' || name === 'Bottom'
      ? area.x + area.width / 2 - width / 2
      : area.x;
  const y = name.startsWith('Bottom')
    ? area.y + area.height - height
    : name === 'Left' || name === 'Right'
      ? area.y + area.height / 2 - height / 2
      : area.y;
  return { x, y, width, height };
};
