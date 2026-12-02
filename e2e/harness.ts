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

/** Boot the harness with the built plugin loaded and wait until it is ready. */
export const boot = async (page: Page, { persisted }: BootOptions = {}) => {
  if (persisted) {
    await page.addInitScript((value) => {
      localStorage.setItem('portal', JSON.stringify(value));
    }, persisted);
  }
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
