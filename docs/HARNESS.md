# Steam UI harness

Smoke tests that load the built plugin into **Valve's real Steam Deck UI code** in headless Chromium, with no Steam Deck, no Steam client and no Steam login. Tracking issue: #49.

```bash
pnpm test:e2e            # build, then run e2e/ against the cached Deck-stable steamui
pnpm harness             # just serve it: open http://127.0.0.1:5173/__harness/ in a browser
pnpm steamui:fetch -- --refresh   # check Valve's manifest for a newer client (downloads only if changed)
```

The first `pnpm test:e2e` on a machine downloads the bundle once (about 36 MB). After that, nothing touches the network unless you pass `--refresh`.

## What it is

The Deck's Gamepad UI is a web bundle (`steamui`) that Valve publishes on the public client-update CDN:

- the manifest is `client-update.steamstatic.com/steam_client_steamdeck_stable_steamrt64` (or `_publicbeta_`);
- the bundle is `steamui_websrc_all.zip.<sha1>`.

`scripts/steamui/fetch.mjs` downloads it, verifies the SHA-256 from the manifest, and caches it under `~/.cache/decky-portal/steamui/<channel>/<client version>/` (override with `STEAMUI_CACHE`, or point `STEAMUI_DIR` at any extracted `steamui`).

`harness/server.mjs` serves that bundle with a small bootstrap page (`harness/`). The page:

1. Loads Steam's webpack chunks with a stub `SteamClient` (`fakes/steam-client.js`) and waits for chunk loading to settle.
2. Exposes Steam's own React as `SP_REACT` / `SP_REACTDOM` / `SP_JSX`, as Decky Loader does.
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

These still need the pre-release Deck checklist in `TESTING.md`.

## CI and being polite to Valve

`.github/workflows/steamui-smoke.yml`:

- **Contacting Valve:** only the `refresh` job contacts Valve's CDN, and it runs only on its weekly schedule or a manual `workflow_dispatch`. It downloads only when the Deck client version has changed, and saves the bundle to the Actions cache, keyed by version.
- **PR and push runs:** they only restore that cache. If there's no cache yet, they skip with a warning. Run the workflow manually on `main` once to seed it.
- **No redistribution:** the bundle is never committed or uploaded as an artifact; only Playwright reports and screenshots are.
- **Non-blocking for now:** `stable` is the real check; `beta` is an early warning for Steam changes heading to stable, such as the move to ES modules that will need `@decky/ui` 5.

## Writing a test

Use `boot(page, { persisted })` to seed Portal's saved state (same shape as the `portal` localStorage key). Then drive Steam's windows with `setWindow` and assert on `views()` / `calls()`. `afterEach` attaches a screenshot and fails the test if `pluginErrors` isn't empty. Query the QAM panel by visible text inside `#qam`, as a user would.
