# agent-handoff (contributor tooling)

Project guidance lives in the root `AGENTS.md` (imported below). This file only describes the omp/Claude Code dev setup for working on the repo.

@../AGENTS.md

## Layout

- `.omp/` — oh-my-pi (omp) project config: skills, agents, commands, rules, hooks, tools, MCP.
- `.claude/` — Claude Code project config. Mirrors `.omp/` where both tools support the same feature.
- `.omp/AGENTS.md` is the single source of truth for project guidance; `.claude/CLAUDE.md` imports it.

## Conventions

- One skill per directory: `<skills-root>/<skill-name>/SKILL.md`. Discovery is one level deep, not recursive.
- Every `SKILL.md` has YAML frontmatter with `name` (equals directory name) and a specific `description`.
- Keep skill assets (scripts, references, templates) inside the skill's own directory and reference them by relative path.
- Skills present in both `.omp/skills/` and `.claude/skills/` MUST stay byte-identical; change one, copy to the other.
- Agents, commands, and rules live in both trees only when the feature exists in both tools; formats differ slightly (see each tree's files).

## Where things go

| Concern | omp | Claude Code |
| --- | --- | --- |
| Project guidance | `.omp/AGENTS.md` | `.claude/CLAUDE.md` (imports omp file) |
| Always-on hard rules | `.omp/RULES.md` | `.claude/rules/*.md` |
| Skills | `.omp/skills/<name>/SKILL.md` | `.claude/skills/<name>/SKILL.md` |
| Subagents | `.omp/agents/*.md` | `.claude/agents/*.md` |
| Slash commands | `.omp/commands/*.md` | `.claude/commands/*.md` |
| Hooks | `.omp/hooks/{pre,post}/*.ts` | `hooks` key in `.claude/settings.json` |
| MCP servers | `.omp/mcp.json` | `.mcp.json` (project root) |
| Settings | `.omp/config.yml` | `.claude/settings.json` |
