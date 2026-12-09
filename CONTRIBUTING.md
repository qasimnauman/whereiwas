# Contributing

Thanks for helping. This project has a few non-negotiable rules, enforced by tests:

1. **No data leaves the machine.** No network APIs, telemetry or update checks.
2. **Zero dependencies** and no install-time scripts. Node.js built-ins only.
3. **Hooks must never break the host tool.** Any failure exits 0 and is logged locally.

`test/privacy.test.mjs` fails the build if you break 1 or 2. If a change genuinely needs an exception, say why in the pull request.

## Setup

Node.js 20 or newer. No install step.

```sh
npm test                 # node --test
npm run dogfood          # install whereiwas into this repo (private mode, git-ignored)
```

## Layout

| Path | Purpose |
| --- | --- |
| `runtime/` | Copied verbatim into a user's `.whereiwas/`, and run in place by the plugins. Hooks run this. Includes `runtime/templates/` (the `STATE.md` and `TASKS.md` seeds). |
| `src/`, `bin/` | The installer (`init`, `uninstall`) and the plugin file generator. Not copied into projects. |
| `templates/` | The `AGENTS.md` blocks the installer writes (single-user and team) |
| `skills/`, `hooks/`, `.claude-plugin/`, `.agents/`, `plugin.json` | The plugin build. `hooks/hooks.json` and `hooks/codex.json` are generated: run `npm run build:plugin` after changing the event table in `src/install.mjs` |
| `test/` | `node:test` suites |
| `docs/` | Architecture and per-tool notes |

## Adding or fixing a tool

1. Map the tool's hook events to kinds (`start`, `prompt`, `tool`, `stop`, `fail`, `compact`, `end`) in `runtime/lib/adapters.mjs`, and add the response format for session-start injection.
2. Add its hook config to `EVENTS` and `handler()` in `src/install.mjs`, merging into the user's existing file.
3. Add tests (event mapping in `test/runtime.test.mjs`, merge and uninstall in `test/install.test.mjs`).
4. Update `docs/tools.md`, and say honestly whether you verified it in a real session.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/): `feat(runtime): ...`, `fix(installer): ...`, `docs: ...`, `test: ...`
- Keep commits focused. Update `CHANGELOG.md` for user-visible changes.
- Do not include real prompts, paths or logs from your own `.whereiwas/` in issues or pull requests.
