# Scripts, Releases and Decky Conventions

How Portal is checked, packaged and released, and where that differs from Decky's own guidance.

## Scripts

Run them with pnpm 9. `packageManager` in `package.json` pins the exact version, for CI too.

| Script                    | What it must do                                                               | When                                |
| ------------------------- | ----------------------------------------------------------------------------- | ----------------------------------- |
| `pnpm verify`             | Typecheck, lint, format check, unit tests with coverage, build                | While coding                        |
| `pnpm test:e2e`           | Build, then Steam UI tests against the current Deck-stable client             | Rendering, layout or `@decky/ui`    |
| `pnpm check`              | `verify`, then the Steam UI tests on the same build                           | Before a Deck test or a PR          |
| `pnpm harness`            | Build, then open the Steam UI tests in Playwright's UI                        | Debugging those tests               |
| `pnpm deck:build`         | Build and package `out/Portal.zip`. Runs no tests and needs no Docker         | To get an installable zip           |
| `pnpm deck:deploy`        | Install `out/Portal.zip` on the Deck in `deck.json` over SSH, restart Decky   | After `deck:build`; needs `rsync`   |
| `pnpm deck:builddeploy`   | `deck:build`, then `deck:deploy`                                              | On-device testing                   |

`pnpm check` is the gate: a change isn't ready until it passes. `verify` alone can't see Steam changes that break Portal, because it runs against mocks.

### The zip

```
Portal.zip
└── Portal/
    ├── dist/index.js (and its source map)
    ├── package.json   Decky reads the version from here
    ├── plugin.json
    ├── README.md
    └── LICENSE
```

## CI

| Trigger          | Workflow              | Runs                            |
| ---------------- | --------------------- | ------------------------------- |
| PR, push to main | `ci.yml`              | `pnpm verify`                   |
| PR, push to main | `steamui-smoke.yml`   | `pnpm test:e2e`                 |
| PR merged        | `release-from-pr.yml` | `pnpm check`, zip, tag, release |

Nothing runs on a schedule. The release run covers the case where Steam updates between PRs: it always tests against the current client.

The `ci` and `Smoke` checks should be required on `main`. That is a repository setting (Settings → Rules), not something in this repo.

## Releasing

**Merging a PR to `main` releases it.** There is nothing else to do: `release-from-pr.yml` picks the version, tests the merged commit, and publishes the zip.

Label the PR before merging to choose the version:

| Label                               | From `1.0.1`, releases                          |
| ----------------------------------- | ----------------------------------------------- |
| none, or `semver:patch`             | `1.0.2`                                         |
| `semver:minor`                      | `1.1.0`                                         |
| `semver:major`                      | `2.0.0`                                         |
| `semver:prerelease`                 | `1.1.0-pre.1`, then `-pre.2`, and so on         |
| `semver:prerelease` + another label | A prerelease of that bump, e.g. `1.0.2-pre.1`   |

- Every merge counts, including docs and Dependabot PRs. Group small changes into one PR to avoid extra releases.
- For changes users can see or feel, run `pnpm deck:builddeploy` and the [Deck checklist](#deck-checklist) before merging. Use `semver:prerelease` if that hasn't happened yet: the README's download link skips prereleases.
- If a check fails, nothing is published. Re-run the workflow if it was a fluke; otherwise merge a fix, and that merge releases both changes. Re-running is safe: a commit that is already in a release, its own or a later one, is refused.
- Merging several PRs at once is fine, but GitHub keeps only the newest waiting release. A skipped one ships with the next, under that PR's label.
- To replace a bad release, merge a fix.

### Where the version lives

Git tags hold the version. The workflow counts up from the highest stable tag and writes the result into the zip's `package.json`, which is what Decky shows. It isn't committed back.

Don't edit `version` in the repo's `package.json`. It stays at `1.0.0` as the lowest number to count from, because every build up to `v0.2.0-pre.2` reported `1.0.0` whatever its tag said, and a lower release would look like a downgrade to update tools (#46). Local builds therefore always show `1.0.0`.

### Deck checklist

For changes users can see or feel. These are the things local tests can't show. Use an up-to-date SteamOS Stable or Beta and a current Decky Loader, and note both versions in the PR.

- [ ] A real site renders and plays video over a running game.
- [ ] Touch and gamepad input reach the page, the control bar and the game as expected.
- [ ] The game still runs smoothly.
- [ ] The **View** dropdown opens and moves the view.
- [ ] The address and bookmark dialogs open, accept typing and save.
- [ ] The view stays clear of the real Steam menu, Quick Access Menu and keyboard.
- [ ] Settings survive a Steam restart.

## Where we differ from Decky

Checked in December 2026 against the [plugin template](https://github.com/SteamDeckHomebrew/decky-plugin-template), the [wiki](https://wiki.deckbrew.xyz/en/plugin-dev/getting-started) and the [plugin database](https://github.com/SteamDeckHomebrew/decky-plugin-database). Follow Decky by default, and add a row here when we choose not to.

| Decky                                                    | Portal                                              | Why                                                                                                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Distribute through the Plugin Store                      | GitHub releases, installed from the zip             | The store doesn't accept AI-written code, and we respect that. Its submission steps, such as third-party testing, don't apply. |
| Package with the Decky CLI, which builds in Docker       | `scripts/build.sh` runs the normal build and zips it | Docker is only required for custom backends, and Portal has none. We also release with the toolchain we test: Decky's builder has moved to pnpm 12. |
| Bump `version` in `package.json` before each update       | The release workflow sets it from the PR's label     | Less work per release. The released zip still carries the right version, which is all Decky reads. |
| Deploy with VS Code tasks, Deck password in settings     | `pnpm deck:deploy`, which asks for the password      | Works from any editor, and no password is stored on disk.                                                                       |
| No guidance on automated tests                           | Unit tests and Steam UI tests                       | Steam updates break plugins without warning, and no store review will catch it for us.                                          |
| Python `SettingsManager` for settings                    | `localStorage`                                      | Portal has no Python backend. Moving to durable storage is tracked in #33.                                                      |

Where we follow Decky on purpose:

- the zip layout and required files;
- the version in the zip's `package.json`;
- pnpm 9 and lockfile version 9.0;
- the current `@decky/ui`;
- testing on SteamOS Stable or Beta.
