# Changelog

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Installer: `agent-handoff init` and `uninstall`, with private (default) and `--share` modes.
- Runtime: hook entry point, `status`, `note` and `purge` commands; local event log and `AUTO.md` snapshot.
- Adapters for Claude Code, Codex CLI, Gemini CLI, Cursor and omp.
- Cut-off detection: a session that never reached a stop event, or Claude Code's `StopFailure`, is reported as not ended cleanly.
- Best-effort secret redaction, `logPrompts` / `logCommands` switches, owner-only file permissions on POSIX.
- Tests, including privacy guards that fail on network APIs, dependencies or install scripts.
