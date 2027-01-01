# AGENTS.md

This file provides guidance for coding agents working in this repository.

## Project Overview

Decky Portal is a Steam Deck plugin (Decky Loader) that provides a floating in-game web browser (Picture-in-Picture). It lets users view websites like YouTube, Netflix, and Twitch in a popup window while gaming. Forked from [decky-pip](https://github.com/rossimo/decky-pip), now being overhauled into a full-featured browser companion.

Shipped so far: the floating view (Picture / Expand / Minimised modes, 8 positions, size and margin), an on-screen control bar, and bookmarks with up to 4 pinned to the Quick Access Menu. Open work is tracked in GitHub issues on `ajustinjames/decky-portal`. This repo is a fork, so always pass `-R ajustinjames/decky-portal` to `gh`; the upstream `rossimo/decky-pip` is not ours.

## Verifying a change

Run `pnpm check` before calling a change done. It covers everything CI runs: `pnpm verify` (typecheck → lint → format:check → test:coverage → build; `.github/workflows/ci.yml`), then the Playwright smoke tests against Valve's real Deck UI (`.github/workflows/steamui-smoke.yml`). `pnpm verify` is the faster check while you work, but it runs against mocks, so it can't see a Steam update break Portal. Run `pnpm format` to fix formatting rather than hand-editing whitespace.

The smoke tests need Chromium once: `pnpm exec playwright install chromium`. If they fail without a related change, Steam has probably updated: look for a newer `@decky/ui` first, then at Portal's own Steam lookups (`src/hooks/use-ui-composition.tsx`) and the harness (`docs/HARNESS.md`).

Unit tests can't exercise Steam itself (BrowserView, Gamepad UI windows, real `@decky/ui` components). Say so explicitly when a change needs an on-device check.

## Commands

```bash
pnpm check            # Everything CI checks: verify, then the Steam UI smoke tests — run before finishing
pnpm verify           # The main CI job's checks, in its order (excludes the smoke tests)
pnpm build            # Build with Rollup (@decky/rollup plugin) → dist/
pnpm typecheck        # TypeScript type check of src/ and e2e/
pnpm lint             # ESLint check
pnpm lint:fix         # ESLint auto-fix
pnpm format           # Prettier format src/**/*.{ts,tsx}
pnpm format:check     # Prettier check only
pnpm test             # Vitest run once
pnpm test:watch       # Vitest watch mode
pnpm test:coverage    # Vitest with coverage (80% thresholds for statements/functions/lines, 75% branches)
pnpm test:e2e         # Build, then Playwright smoke tests against Valve's real Deck UI (docs/HARNESS.md)
pnpm deck:build       # Build + zip into out/ (reads plugin.json); no Docker
pnpm deck:deploy      # Deploy zip to Steam Deck over SSH (reads deck.json)
pnpm deck:builddeploy # Build then deploy in one step
```

Run a single test file: `pnpm vitest run src/components/portal-view.test.tsx`

**Requirements:** Node >=26 (see .nvmrc), pnpm 9 (pinned by `packageManager` in `package.json`, which CI also reads). Newer pnpm versions switch to the pinned one by themselves; with no pnpm installed, use `npx -y pnpm@9.15.9 <command>`.

Releases: every PR merged to `main` is released, as a patch unless it has a `semver:minor`, `semver:major` or `semver:prerelease` label. Don't edit `version` in `package.json`; the workflow sets it. `docs/RELEASING.md` specifies the scripts, the release process, and where we deliberately differ from Decky's conventions; update it when any of those change.

## Architecture

### JSX Configuration

JSX uses React's automatic runtime (`"jsx": "react-jsx"`), and code imports from `react` as usual. Portal never bundles React: `@decky/rollup` rewrites `react`, `react/jsx-runtime` and `react-dom` to Steam's own copies (`window.SP_REACT`, `window.SP_JSX`, `window.SP_REACTDOM`), which Decky Loader exposes. `react` and `react-dom` are pinned to the version Steam ships so types and tests match what runs on the Deck. Unit tests use the real `react` package.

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
- **`src/hooks/use-ui-composition.tsx`** — Finds Steam's composition hook via `findModuleExport` / `findVar` so the overlay can render over games.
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
- A file-local `vi.mock('@decky/ui', …)` is only for scenario spies the shared mock can't express (see `portal-view.test.tsx` for BrowserView/nav trees, `use-ui-composition.test.tsx` for Steam module lookups).
- Additional mocks in `src/__mocks__/` for steam-browser and localStorage
- Test files live alongside source as `*.test.{ts,tsx}` (e.g. `src/lib/geometry.test.ts` next to `src/lib/geometry.ts`)
- `e2e/` holds Playwright smoke tests run by `pnpm test:e2e`. They load the built `dist/` into Valve's real Deck UI bundle (`harness/`, see `docs/HARNESS.md`), with faked Steam windows and BrowserView. Run them for changes to rendering, layout or anything touching `@decky/ui`. They still can't show real BrowserView rendering, input over a game or gamepad focus; say so when a change needs an on-device check.
- Query by role, label or visible text, as a user would. Coverage thresholds (80/75) are enforced by the main CI job.

### UI Library

Uses `@decky/ui` components (PanelSection, ButtonItem, ToggleField, SliderField, DropdownItem, ConfirmModal, showModal). Styling uses `quickAccessMenuClasses` and inline styles — no separate CSS files.

## Code Style

- Strict TypeScript (`strict: true`)
- Prettier: single quotes, trailing commas, 2-space indent, 100 char width, semicolons
- ESLint: unused vars allowed with `_` prefix, `no-explicit-any` is a warning, `no-console` is a warning
- Use strict equality (`===`/`!==`) for enum comparisons

## Policy

AI-generated code is permitted but must be reviewed before merge. No AI-generated visual/audio assets allowed. See `docs/AI_CODE_POLICY.md`.
