# Steam UI harness

Smoke tests that load the built plugin into **Valve's real Steam Deck UI code** in headless Chromium, with no Steam Deck, no Steam client and no Steam login. Tracking issue: #49.

```bash
pnpm test:e2e            # build, then run e2e/ against the current Deck-stable steamui
pnpm harness             # build, then open Playwright's UI to step through the tests
```

Each run reads Valve's client manifest (a few KB) and downloads the bundle (about 36 MB) only when that Deck client version isn't cached yet, so you always test against the current client. Offline, it uses the newest cached copy.

## What it is

The Deck's Gamepad UI is a web bundle (`steamui`) that Valve publishes on the public client-update CDN:

- the manifest is `client-update.steamstatic.com/steam_client_steamdeck_stable_steamrt64`;
- the bundle is `steamui_websrc_all.zip.<sha1>`.

`scripts/steamui/fetch.mjs` downloads it, verifies the SHA-256 from the manifest, and caches it under `~/.cache/decky-portal/steamui/<client version>/`, keeping the newest two versions (or point `STEAMUI_DIR` at any extracted `steamui`).

`harness/server.mjs` serves that bundle with a small bootstrap page (`harness/`). The page:

1. Loads Steam's ES modules with a stub `SteamClient` (`fakes/steam-client.js`) and waits for chunk loading to settle.
2. Scans Steam's modules with `@decky/ui`'s `initModules`, as Decky Loader 4 does. Variables that Steam doesn't export are only reachable through the DevTools protocol, so the page has to run under Playwright (`__harnessResolveScope` in `e2e/harness.ts`), not in a plain browser. Then it exposes Steam's own React as `SP_REACT` / `SP_REACTDOM` / `SP_JSX`, as Decky Loader does.
3. Loads `@decky/ui` as `window.DFL` against Steam's modules. Every export Portal uses resolves on the current Deck-stable client.
4. Installs fakes for:
   - Decky's plugin API (`fakes/decky.js`);
   - `Router.WindowStore.GamepadUIMainWindowInstance`, whose `CreateBrowserView` draws a blue box and records `LoadURL` / `SetBounds` / `SetVisible` / `Destroy`;
   - Steam's nav menu, QAM and keyboard windows behind `getGamepadNavigationTrees()` (`fakes/steam-windows.js`).
5. Imports `dist/index.js` exactly as Decky does. The global component renders inside Steam's window-instance React context, and the QAM panel is mounted only while the fake QAM is open, as in Decky.

`window.__harness` exposes:

- `status`;
- `pluginErrors`: errors from Portal or `@decky/ui`. Steam's own startup noise goes to `errors`;
- `calls`;
- `api.setWindow('qam' | 'nav' | 'keyboard', open)`, `api.views()` and `api.unload()`.

`e2e/harness.ts` wraps these for tests.

## What it catches, and what it doesn't

**It catches:**

- `@decky/ui` lookups that no longer resolve on current Steam;
- render crashes inside Steam's real components;
- the plugin lifecycle (load, QAM, unload);
- what Portal asks of the BrowserView: URL, visibility, bounds;
- layout against the nav menu, QAM and keyboard in every position.

**It doesn't catch:**

- real `BrowserView` rendering, input routing over a game, gamepad focus, or performance;
- the exact size of Steam's windows. `DECK_WINDOWS` in `fakes/steam-windows.js` is approximate; the keyboard height in particular mirrors Portal's own guess. Calibrate it against a real Deck when one is handy.

These still need the [Deck checklist](RELEASING.md#deck-checklist).

## CI

`.github/workflows/steamui-smoke.yml` runs against the Deck's stable client on pushes and PRs to `main`:

- **Fetching:** it reads the client version from the manifest and uses it as the `actions/cache` key, so the bundle is downloaded once per Deck client release, the same way most CI caches toolchains.
- **No redistribution:** the bundle is never committed or uploaded as an artifact. On failure, CI uploads the Playwright report with screenshots only. Traces are kept locally because they hold network response bodies, Valve's `index.html` and stylesheets included.

## Writing a test

Use `boot(page, { persisted })` to seed Portal's saved state (same shape as the `portal` localStorage key). Then drive Steam's windows with `setWindow` and assert on `views()` / `calls()`. `afterEach` fails the test if `pluginErrors` isn't empty; Playwright keeps a screenshot of failures, plus a trace when run locally. Query the QAM panel by visible text inside `#qam`, as a user would.
