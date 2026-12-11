# AGENTS.md

This file provides guidance for coding agents working in this repository.

## Project Overview

Decky Portal is a Steam Deck plugin (Decky Loader) that provides a floating in-game web browser (Picture-in-Picture). It lets users view websites like YouTube, Netflix, and Twitch in a popup window while gaming. Forked from [decky-pip](https://github.com/rossimo/decky-pip), now being overhauled into a full-featured browser companion.

Shipped so far: the floating view (Picture / Expand / Minimised modes, 8 positions, size and margin), an on-screen control bar, and bookmarks with up to 4 pinned to the Quick Access Menu. Open work is tracked in GitHub issues on `ajustinjames/decky-portal`. This repo is a fork, so always pass `-R ajustinjames/decky-portal` to `gh`; the upstream `rossimo/decky-pip` is not ours.

## Verifying a change

Run `pnpm verify` before calling a change done. It runs the same checks as the main CI job (`.github/workflows/ci.yml`): typecheck → lint → format:check → test:coverage → build. The Playwright smoke tests run in a separate Steam UI workflow (`.github/workflows/steamui-smoke.yml`); run `pnpm test:e2e` yourself when a change touches rendering, layout or `@decky/ui`. Run `pnpm format` to fix formatting rather than hand-editing whitespace.

Unit tests can't exercise Steam itself (BrowserView, Gamepad UI windows, real `@decky/ui` components). Say so explicitly when a change needs an on-device check.

## Commands

```bash
pnpm verify           # The main CI job's checks, in its order — run before finishing (excludes test:e2e)
pnpm build            # Build with Rollup (@decky/rollup plugin) → dist/
pnpm typecheck        # TypeScript 7 type check (tsc --noEmit)
pnpm lint             # Biome lint (warnings fail too)
pnpm lint:fix         # Biome lint with safe fixes
pnpm format           # Prettier format src/**/*.{ts,tsx}
pnpm format:check     # Prettier check only
pnpm test             # Vitest run once
pnpm test:watch       # Vitest watch mode
pnpm test:coverage    # Vitest with coverage (80% thresholds for statements/functions/lines, 75% branches)
pnpm test:e2e         # Build, then Playwright smoke tests against Valve's real Deck UI (docs/HARNESS.md)
pnpm deck:build       # Docker build + zip into out/ (reads plugin.json)
pnpm deck:deploy      # Deploy zip to Steam Deck over SSH (reads deck.json)
pnpm deck:builddeploy # Build then deploy in one step
```

Run a single test file: `pnpm vitest run src/components/portal-view.test.tsx`

**Requirements:** Node >=26 (see .nvmrc), pnpm >=9, Docker (for deck:build)

## Architecture

### JSX Configuration

This project does **not** use standard React JSX. The TSConfig maps JSX to Steam's internal React:
- `jsxFactory`: `window.SP_REACT.createElement`
- `jsxFragmentFactory`: `window.SP_REACT.Fragment`

The test setup (`src/__tests__/setup.ts`) initializes `window.SP_REACT` from the real React import. This is critical for tests to work.

### State Management

Uses **cotton-box** (not Redux). The `State` type and `GlobalContext` live in `src/hooks/global-state.tsx`; the `StateManager<State>` instance is created in `src/index.tsx` and provided to both the global component and the QAM panel. Fields: `viewMode`, `previousViewMode`, `position`, `visible`, `margin`, `size`, `url`, `controlBar`, `bookmarks`, `quickAccessIds`, `bookmarksInitialised`.

Only `position`, `margin`, `size`, `url`, `bookmarks`, `quickAccessIds` and `bookmarksInitialised` are persisted, to localStorage under key `"portal"` (`PORTAL_STORAGE_KEY`). Anything in Steam's shared context can write there, so reads go through `sanitizePersistedState` in `src/lib/storage.ts`.

Access state in components via the `useGlobalState()` hook which returns `{ state, setState, context }`.

### Core Components

- **`src/index.tsx`** — Plugin entry point. Builds the state manager (defaults + persisted state + default bookmark seeding), registers the global component and QAM content via `definePlugin()`, and removes the global component in `onDismount`.
- **`src/components/portal-view.tsx`** — Main browser view (~440 lines). Manages BrowserView lifecycle and calculates positioning to avoid Steam UI (nav menu, QAM, virtual keyboard). Polls UI bounds every 250ms (`DECK_BOUNDS_POLL_MS`) while the view or the minimised indicator is shown. Renders `ControlBar` and, when minimised, `MinimisedIndicator`.
- **`src/components/control-bar.tsx`** — On-screen buttons beside the view: expand/compress, cycle size (Picture mode), minimise, close. Collapses after inactivity via `useAutoHide` (always shown in Expand).
- **`src/components/minimised-indicator.tsx`** — Small marker shown while the view is minimised; tapping it restores the view.
- **`src/components/settings.tsx`** — Quick Access Menu panel.
- **`src/components/quick-access-bookmarks.tsx`** — Pinned bookmarks in the QAM panel.
- **`src/components/manage-bookmarks-modal.tsx`**, **`bookmark-edit-modal.tsx`**, **`bookmark-icon.tsx`** — Bookmark management UI.
- **`src/components/modal.tsx`** — HOC (`modalWithState`) that wraps modals with global state context.
- **`src/components/url-modal.tsx`** — URL input modal.
- **`src/hooks/use-ui-composition.tsx`** — Finds Steam's composition hook via `findModuleChild` so the overlay can render over games.
- **`src/lib/bookmarks.ts`**, **`default-bookmarks.ts`** — Pure bookmark operations (`MAX_BOOKMARKS` 100, `MAX_QUICK_ACCESS` 4) and first-run seeding.
- **`src/lib/url.ts`** — `isSafeUrl` / `normalizeUrl`. Only http(s) URLs may reach the BrowserView.

### Geometry System

`src/lib/geometry.ts` implements rectangle intersection math to calculate safe areas for the browser overlay, preventing overlap with Steam's system UI elements.

### Key Constants (`src/lib/util.ts`)

- Screen: 854×534 (Steam Deck resolution)
- PiP window: ~341×184 (40% width, 1:1.85 aspect ratio)
- `ViewMode` enum: Expand (1), Picture (2), Closed (3), Minimised (4)
- `Position` enum: 8 positions (TopLeft through Left)

### Browser Integration

Uses Steam's internal browser via `Router.WindowStore?.GamepadUIMainWindowInstance.CreateBrowserView()`. The BrowserView is created in an effect (`useBrowserView`), never during render, and managed with `LoadURL`, `SetBounds`, `SetVisible`, `Destroy`. Attached to `window.portal` for debugging while it exists.

### Testing

- Vitest with happy-dom environment
- `@decky/api` and `@decky/ui` are aliased in `vitest.config.ts` to shared mocks in `src/__mocks__/` (`decky-api.ts`, `decky-ui.tsx`). Don't add an inline `vi.mock('@decky/ui', …)` just to render a component: extend the shared mock instead, matching the props the source really passes.
- A file-local `vi.mock('@decky/ui', …)` is only for scenario spies the shared mock can't express (see `portal-view.test.tsx` for BrowserView/nav trees, `use-ui-composition.test.tsx` for `findModuleChild`).
- Additional mocks in `src/__mocks__/` for steam-browser and localStorage
- Test files live alongside source as `*.test.{ts,tsx}` (e.g. `src/lib/geometry.test.ts` next to `src/lib/geometry.ts`)
- `e2e/` holds Playwright smoke tests run by `pnpm test:e2e`. They load the built `dist/` into Valve's real Deck UI bundle (`harness/`, see `docs/HARNESS.md`), with faked Steam windows and BrowserView. Run them for changes to rendering, layout or anything touching `@decky/ui`. They still can't show real BrowserView rendering, input over a game or gamepad focus; say so when a change needs an on-device check.
- Query by role, label or visible text, as a user would. Coverage thresholds (80/75) are enforced by the main CI job.

### UI Library

Uses `@decky/ui` components (PanelSection, ButtonItem, ToggleField, SliderField, DropdownItem, ConfirmModal, showModal). Styling uses `quickAccessMenuClasses` and inline styles — no separate CSS files.

## Code Style

- Strict TypeScript (`strict: true`). `pnpm typecheck` runs TypeScript 7; the Rollup build still compiles with the TypeScript 5 that `@decky/rollup` brings, because `@rollup/plugin-typescript` needs the compiler API that TypeScript 7 doesn't ship. Keep `tsconfig.json` valid for both.
- Prettier: single quotes, trailing commas, 2-space indent, 100 char width, semicolons
- Biome (`biome.json`, lint only; Prettier formats) lints `src`, `e2e`, `harness`, `scripts` and root configs. It uses the recommended set plus stricter rules: unused imports/vars/params, `import type`, no `any`, no non-null `!` in app code, no shadowing, no import cycles, floating/misused promises, exhaustive hook deps, and `console` limited to `error`/`warn` in `src`. Warnings fail `pnpm lint` too. Tests, mocks and the harness may use `!` and empty no-op functions. Fix a finding rather than suppress it; when a suppression is right, use `// biome-ignore <rule>: <reason>`.
- Use strict equality (`===`/`!==`) for enum comparisons

## Policy

AI-generated code is permitted but must be reviewed before merge. No AI-generated visual/audio assets allowed. See `docs/AI_CODE_POLICY.md`.
