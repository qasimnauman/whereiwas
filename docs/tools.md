# Tool integrations

Verification levels:

- **Documented**: hook events, config format and output fields come from the tool's official documentation, and the runtime is tested against payloads of that shape.
- **Checked locally**: also exercised against real files on a developer machine.
- **Assumed**: not confirmed by documentation I could read.

Claude Code (CLI 2.1.340, Windows) and omp were run end to end in real sessions; Codex CLI, Gemini CLI and Cursor were not (they are not installed on the development machine), so they rely on documentation. The runs used the headless modes (`claude -p`, `omp -p`), not the interactive screens. `node .whereiwas/bin/whereiwas.mjs doctor` shows, per tool, whether events have actually arrived on your machine.

| Tool | Hook config written | Context at session start | Status |
| --- | --- | --- | --- |
| Claude Code | `.claude/settings.local.json` (private) or `.claude/settings.json` (`--share`, `--team`) | `hookSpecificOutput.additionalContext` on `SessionStart` | Run end to end as a project install, as a plugin (`--plugin-dir`; the marketplace add and install commands from GitHub also worked) and in team mode: `SessionStart`, `UserPromptSubmit`, `PostToolUse`, `Stop` and `SessionEnd` arrived, the model quoted the injected context, a session killed mid-work was reported as cut off and `RECOVERED.md` listed its request, files and commands. `StopFailure` (usage limit) was not triggered |
| Codex CLI | `.codex/hooks.json` | `hookSpecificOutput.additionalContext` on `SessionStart`. The installer sets `additionalContextLimit: 4000`, because Codex truncates above 2500 tokens by default | Documented, including the output format. Hooks must be trusted via `/hooks`. `transcript_path` may be null and Codex says the transcript format is not stable, so recovery is best effort |
| Gemini CLI | `.gemini/settings.json`, plus `GEMINI.md` importing `AGENTS.md` | `hookSpecificOutput.additionalContext` on `SessionStart`; `AfterAgent` carries `prompt_response` | Documented. Transcript recovery is best effort and unverified |
| Cursor | `.cursor/hooks.json` | `additional_context` | Hook events documented. The `sessionStart` output field is **assumed**: the documentation I could reach lists `additional_context` for other events only. `AGENTS.md` is the fallback |
| omp | `.omp/hooks/pre/whereiwas.ts` (project install) or the plugin's `package.json` `omp.extensions` | none (logging only); the `AGENTS.md` block, or in plugin mode the skill, tells the model to read the files | Run end to end as a project install and as a plugin (the marketplace add and install commands from GitHub also worked): `session_start`, `before_agent_start` (field `prompt`), `tool_result` (fields `tool_name`, `tool_input`), `agent_end` and `session_shutdown` arrived |

## Notes

- **Working directory.** Claude Code resolves the script through `${CLAUDE_PROJECT_DIR}`. The other tools use `node .whereiwas/bin/whereiwas.mjs`, so start them from the project root. A missing script makes the hook fail harmlessly.
- **Tools without hooks.** The `AGENTS.md` block alone is enough for any tool that reads `AGENTS.md`; the model is told to read `.whereiwas/` itself. For anything else, paste the output of `node .whereiwas/bin/whereiwas.mjs status`.
- **Account switching.** No tool exposes the active account to hooks. Set `WHEREIWAS_ACCOUNT` to record it.
- **Limit reset times.** None of the hook payloads documented here include a reset time. Pass one yourself with `whereiwas.mjs limit <tool> --resets "<text>"`.
- **Transcripts.** Recovery reads only the path a tool reported in its hook payload (or one you pass). Claude Code warns the transcript file is written asynchronously and may lag the current turn, which is why the runtime records each turn's `last_assistant_message` from the hook instead.

## Reporting results

Open an issue with: tool and version, OS, the output of `whereiwas.mjs doctor`, whether the new session showed the "Handoff context" block, and the contents of `.whereiwas/errors.log` if it exists (review it for private paths first).
