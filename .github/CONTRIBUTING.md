# Contributing to Decky Portal

Thank you for your interest in contributing to Decky Portal! This document provides guidelines and instructions for contributing to the project.

## Code of Conduct

By participating in this project, you agree to maintain a respectful and inclusive environment for all contributors.

## Getting Started

### Prerequisites

- Node.js >= 26 (see `.nvmrc`)
- pnpm 9 (pinned by `packageManager` in `package.json`)
- Python 3, `zip` and `rsync` (for packaging and deploying to a Deck)
- A Steam Deck with Decky Loader and SSH enabled (for hardware testing)

### Setting Up Development Environment

1. Clone the repository
   ```bash
   git clone {repo url}
   cd decky-portal
   ```
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Create a new branch for your feature/fix:
   ```bash
   git checkout -b feature/your-feature-name
   ```

### Deploying to Steam Deck

1. Copy `deck.example.json` to `deck.json` (gitignored) and update `deckip`, `deckport`, `deckuser`, and `deckdir` to match your Deck. Never put a password in this file — the deploy script prompts for the SSH password interactively.
2. Enable SSH on your Deck (Desktop Mode > Konsole > `sudo systemctl enable --now sshd`).
3. Build and deploy:
   ```bash
   pnpm deck:builddeploy
   ```
   This builds and packages the plugin, deploys the zip over SSH, and restarts plugin_loader.

## Development Workflow

### Available Commands

```bash
pnpm verify           # Main CI job's checks: typecheck, lint, format check, coverage, build
pnpm build            # Build the plugin
pnpm typecheck        # TypeScript type check (tsc --noEmit)
pnpm lint             # Check code style
pnpm lint:fix         # Auto-fix linting issues
pnpm format           # Format code with Prettier
pnpm format:check     # Check formatting
pnpm test             # Run tests
pnpm test:watch       # Run tests in watch mode
pnpm test:coverage    # Run tests with coverage
pnpm check            # verify, then the Steam UI smoke tests
```

See [docs/RELEASING.md](../docs/RELEASING.md) for all scripts and the release process.

### Code Style

- **TypeScript**: Use strict TypeScript (`strict: true`)
- **Formatting**: Prettier with single quotes, trailing commas, 2-space indent, 100 char width
- **Linting**: ESLint rules must pass (unused vars allowed with `_` prefix)
- **Equality**: Use strict equality (`===`/`!==`) for all comparisons, especially enums

### Testing

- All new features should include tests
- Bug fixes should include regression tests
- Run `pnpm check` before opening a PR: it is `pnpm verify` plus the Steam UI smoke tests, the same checks CI runs
- Aim for 80% coverage (statements/functions/lines), 75% branches
- Tests use Vitest with happy-dom environment

### Architecture Notes

Please review [AGENTS.md](../AGENTS.md) for important architectural details:

- **React**: Standard `react` imports and JSX; the build swaps them for Steam's own React
- **State Management**: cotton-box via `useGlobalState()` hook
- **Browser Integration**: Steam's internal BrowserView API
- **Screen Dimensions**: 854×534 (Steam Deck resolution)

## Making Changes

### Commit Messages

- Use clear, descriptive commit messages
- Start with a verb in present tense (e.g., "Add feature", "Fix bug", "Update docs")
- Reference issue numbers when applicable

Example:
```
Add URL history navigation

- Implement forward/back buttons
- Store history in global state
- Add keyboard shortcuts

Fixes #123
```

### Pull Request Process

1. **Before submitting**:
   - Run `pnpm lint:fix` and `pnpm format`
   - Run `pnpm check` and ensure it passes
   - Update documentation if needed
   - Test on actual hardware if possible

2. **Create Pull Request**:
   - Use the PR template
   - Provide a clear description of changes
   - Link related issues
   - Include screenshots/videos for UI changes
   - Disclose AI usage per the AI Code Policy

3. **Review Process**:
   - Address reviewer feedback
   - Keep PR focused on a single feature/fix
   - Rebase on main if needed

4. **After Approval**:
   - Squash commits if requested
   - PR will be merged by maintainers

## AI Code Policy

AI-generated code is permitted but must be reviewed. Please see `docs/AI_CODE_POLICY.md` for full details:

- ✅ AI code assistance is allowed (Copilot, ChatGPT, Claude, etc.)
- ✅ Must be reviewed and understood by contributor
- ✅ Must include tests and documentation
- ❌ AI-generated visual/audio assets are NOT allowed
- 📝 Disclose AI usage in PR description

## Types of Contributions

### Bug Reports

- Use the bug report template
- Include reproduction steps
- Provide system information (plugin version, Decky version, SteamOS version)
- Attach logs if applicable

### Feature Requests

- Use the feature request template
- Explain the problem you're trying to solve
- Describe your proposed solution
- Consider alternatives

### Documentation

- Fix typos, clarify explanations
- Add examples
- Update outdated information
- Improve code comments

### Code Contributions

- Bug fixes
- New features
- Performance improvements
- Refactoring
- Test coverage improvements

## Project Structure

```
decky-portal/
├── src/
│   ├── components/       # React components
│   ├── hooks/           # Custom React hooks
│   ├── lib/             # Utility functions
│   ├── __mocks__/       # Test mocks
│   └── __tests__/       # Test setup
├── .github/             # GitHub templates and workflows
├── docs/                # Documentation
└── dist/                # Build output
```

## Questions?

- Open a [Discussion](https://github.com/ajames20/decky-portal/discussions)
- Check existing [Issues](https://github.com/ajames20/decky-portal/issues)
- Join the [Decky Discord](https://deckbrew.xyz/discord)

## License

By contributing, you agree that your contributions will be licensed under the same license as the project (see LICENSE file).

Thank you for contributing to Decky Portal! 🎮
