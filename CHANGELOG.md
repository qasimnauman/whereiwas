# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.1.0] - 2026-12-09

### Added

- Team mode: `whereiwas init --team` gives each developer their own `STATE.md` and `TASKS.md` under `.whereiwas/team/<name>/`, so several people can work at once without merge conflicts. The session context lists teammates' work, and `team` prints a roster. `--share` is documented as a sequential handoff. See `docs/team.md`.
- Plugin builds: Claude Code plugin and marketplace, Codex plugin (portable `plugin.json`) and marketplace, and an omp extension, all driven by the same runtime. A standalone Gemini CLI extension can be built with `node scripts/build-plugin.mjs --gemini <dir>`. Hook files are generated from the installer's event table and checked in tests.
- Plugin mode: the runtime finds the project from `CLAUDE_PROJECT_DIR`, `WHEREIWAS_PROJECT` or the working directory, seeds `.whereiwas/`, excludes it through `.git/info/exclude`, yields to a project install, and can be disabled per project (`enabled: false`) or globally (`WHEREIWAS_DISABLE=1`).
- Session-start context now includes the CLI path and a short protocol, since a plugin cannot add an `AGENTS.md` block.
- Installer: `whereiwas init` and `uninstall`, with private (default) and `--share` modes.
- Runtime: hook entry point, `status`, `note` and `purge` commands; local event log and `AUTO.md` snapshot.
- Adapters for Claude Code, Codex CLI, Gemini CLI, Cursor and omp.
- Cut-off detection: a session that never reached a stop event, or Claude Code's `StopFailure`, is reported as not ended cleanly. A session continuing after context compaction is not.
- Transcript recovery: after a cut-off session, `RECOVERED.md` is rebuilt from the transcript the tool reported (last requests, files, commands, open todos). Also `recover [--file]`. Marked untrusted.
- Drift detection: commits and changed files since the last recorded activity.
- `STATE.md` freshness: flags edits recorded after it was last written.
- `doctor --report`: a shareable diagnostic with lifecycle gaps, unmapped events and payload field names, containing no prompts, replies, commands or paths. Opt-in `debug` mode records the field names.
- `docs/testing.md`: step-by-step real-session test for each tool.
- `doctor`: which tools have actually delivered events, git-tracking and ignore checks for recorded data, secrets in handoff files, recent errors.
- Failure ledger per tool and account, typed failure reasons, and a manual `limit` command.
- Each turn's final assistant message is recorded (`logAssistant` switch).
- Secrets a model wrote into `STATE.md` or `TASKS.md` are masked in injected context, with a warning.
- Best-effort secret redaction, `logPrompts` / `logCommands` / `logAssistant` switches, owner-only file permissions on POSIX.
- Tests, including privacy guards that fail on network APIs, dependencies or install scripts.

### Fixed

- Codex truncates `SessionStart` context above 2500 tokens by default; the installer now sets `additionalContextLimit: 4000` for it.
