# Tool integrations

Verification levels:

- **Documented**: the hook events, config format and output fields come from the tool's official documentation, and the runtime is tested against payloads of that shape.
- **Not yet run in a real session**: no integration has been exercised end to end inside the actual tool yet. Please report results (without sharing your logs).

| Tool | Hook config written | Context at session start | Verification |
| --- | --- | --- | --- |
| Claude Code | `.claude/settings.local.json` (private) or `.claude/settings.json` (`--share`) | `hookSpecificOutput.additionalContext` on `SessionStart` | Documented; not yet run in a real session |
| Codex CLI | `.codex/hooks.json` | same shape as Claude Code | Documented; **assumes** the Claude-style output is accepted; hooks must be trusted via `/hooks` |
| Gemini CLI | `.gemini/settings.json`, plus `GEMINI.md` importing `AGENTS.md` | `hookSpecificOutput.additionalContext` on `SessionStart` | Documented; not yet run in a real session |
| Cursor | `.cursor/hooks.json` | `additional_context` | Hook events documented; the injection field name is **assumed**. `AGENTS.md` is the fallback |
| omp | `.omp/hooks/pre/handoff.ts` | none (logging only); the `AGENTS.md` block tells the model to read the files | Event names documented; payload fields **assumed** |

## Notes

- **Working directory.** Claude Code resolves the script through `${CLAUDE_PROJECT_DIR}`. The other tools use `node .handoff/bin/handoff.mjs`, so start them from the project root. A missing script makes the hook fail harmlessly.
- **Tools without hooks.** The `AGENTS.md` block alone is enough for any tool that reads `AGENTS.md`; the model is told to read `.handoff/` itself. For anything else, paste the output of `node .handoff/bin/handoff.mjs status`.
- **Account switching.** No tool exposes the active account to hooks. Set `HANDOFF_ACCOUNT` to record it.

## Reporting results

Open an issue with: tool and version, OS, whether `.handoff/LOG.jsonl` got events, whether the new session showed the "Handoff context" block, and the contents of `.handoff/errors.log` if it exists (review it for private paths first).
