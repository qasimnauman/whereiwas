Never commit or push unless the user explicitly asks.
Never write secrets, tokens, or `.env` contents into any file in this repository.
A `SKILL.md` without `name` and `description` frontmatter is invalid; never create one.
Never invoke subagents (the `task` tool, `agent()`/`workpool()` in eval, or Claude Code's Agent tool). Do all work in the main session.
Never add `Co-authored-by` trailers or credit an AI tool in commit messages, code or docs.
Never add network access, telemetry, dependencies or install-time scripts; no user data may leave the machine.
