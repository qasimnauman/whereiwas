# agent-handoff (contributor tooling)

Project guidance lives in the root `AGENTS.md` (imported below). This file only describes the omp and Claude Code dev setup for working on the repo.

@../AGENTS.md

## Dev setup

- `.omp/` is the omp project config (sticky rules in `RULES.md`, settings in `config.yml`). `.claude/` is the Claude Code equivalent (`CLAUDE.md`, `rules/`, `settings.json`).
- `.claude/CLAUDE.md` imports this file, which imports the root `AGENTS.md`, so every tool sees the same rules.
- `npm run dogfood` installs agent-handoff into this repo. Everything it generates (`.handoff/`, hook configs, the `handoff` skill copies) is git-ignored.
