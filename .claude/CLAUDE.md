@../.omp/AGENTS.md

## Claude Code specifics

- Hooks are configured in `.claude/settings.json` under `hooks`; scripts live in `.claude/hooks/`.
- Machine-local overrides go in `.claude/settings.local.json` (gitignored), never in `settings.json`.
- Personal-only preferences belong in `~/.claude/CLAUDE.md`, not here.
