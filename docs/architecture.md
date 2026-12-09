# Architecture

## Components

| Part | Where | Runs when |
| --- | --- | --- |
| Installer | `bin/whereiwas.mjs`, `src/install.mjs` | you run `init` / `uninstall` |
| Runtime CLI | `runtime/bin/whereiwas.mjs` → copied to `<project>/.whereiwas/bin/`, or run in place from a plugin | a tool fires a hook; you run `status`, `doctor`, `recover`, `limit`, `note`, `purge` |
| Adapters | `runtime/lib/adapters.mjs` | one table per tool: event names, payload fields, injection format |
| Store | `runtime/lib/store.mjs` | log, snapshot (`AUTO.md`), injected context, redaction, config |
| Recovery | `runtime/lib/recover.mjs` | session start after a cut-off session; `recover` |
| Doctor | `runtime/lib/doctor.mjs` | `doctor` |
| Plugin files | `.claude-plugin/`, `plugin.json`, `.agents/`, `hooks/`, `skills/` | a tool's plugin system loads them; see [plugins.md](plugins.md) |

## Install modes

`store.mjs` decides where it runs. If the runtime sits inside a folder named `.whereiwas` it is a **project install** and the project is the parent. Otherwise it is a **plugin install**: the project is `WHEREIWAS_PROJECT` or `CLAUDE_PROJECT_DIR`, or the nearest directory from the working directory upward that has `.git` or `.whereiwas`. The data folder is `<project>/.whereiwas/` in both. In plugin mode the first write seeds `STATE.md` and `TASKS.md` (from `runtime/templates/`) and adds the folder to `.git/info/exclude`. A plugin copy does nothing when the project also has a project install, and every hook is a no-op when `enabled` is false.

**Team mode** is on when `.whereiwas/team.json` exists. `PATHS.state` and `PATHS.tasks` then point at `.whereiwas/team/<name>/` for the current developer (`team.mjs`: name from `WHEREIWAS_USER`, `git config user.name`, or the OS user, reduced to a safe slug), and everything else stays where it was. The session context adds the other developers' summaries, read through `safeRead` (regular files only) and clipped. See [team.md](team.md).

The runtime is vendored (copied into the project) instead of called through `npx` or a global install, because hooks fire often and must start fast and offline, and because users can read exactly what runs.

## Event flow

1. A tool fires a hook and runs `node .whereiwas/bin/whereiwas.mjs hook <tool> <event>` with a JSON payload on stdin.
2. The adapter maps the tool's event name to a kind: `start`, `prompt`, `tool`, `stop`, `fail`, `compact`, `end`. Unknown events become `other`.
3. `extract` pulls out the fields we keep: session id, transcript path, tool name, file, command, prompt, the turn's final assistant text, and a reason (a typed error plus its details, or the start source). Read-only tool calls are dropped.
4. Prompts, commands and assistant text are redacted, truncated and (unless disabled) appended to `LOG.jsonl`. Events that mark the end of activity (`start`, `stop`, `fail`, `end`) also record the git `HEAD`.
5. On `start`, `AUTO.md` is rebuilt and any recovery is refreshed **before** the new event is logged, so both describe the previous session. The context is then returned in the tool's injection format. A start whose source is `compact` is the same session continuing, so it is not treated as a new session and no recovery runs.
6. On `stop`, `fail`, `compact`, `end`, `AUTO.md` is rebuilt.
7. Errors are written to `errors.log` and a hook always exits 0.

## What the snapshot says

`AUTO.md` is built from the log and git. The last event that is real activity (not a note, unknown event or compaction marker) decides the verdict:

- `stop` or `end`: ended cleanly.
- `fail`: the turn failed; the typed reason is shown (a usage or rate limit shows as `rate_limit`).
- anything else: the session ended without a stop event.

Further sections: drift (commits and changed files since the `HEAD` recorded at the last activity), `STATE.md` freshness (tool-recorded edits after its modification time, ignoring edits to `.whereiwas/` itself), a failure ledger per tool and account, git state, recent prompts, files touched, notes, the last events.

## Recovery

When a session starts and the previous one ended without a stop event, the runtime reads the newest transcript path any hook reported and extracts: the last user requests, the last assistant message, the files edited, the last commands, and the open items from the last `TodoWrite`. It writes `RECOVERED.md`, headed as untrusted data. A clean previous session removes any stale `RECOVERED.md`. The Claude Code parser reads `user`/`assistant` records and `tool_use` blocks; Codex-style rollout records are read on a best-effort basis. Unknown or malformed lines are skipped. Transcripts above 25 MB are read from the tail.

## Injected context and trust

The injected context tells the model to treat it as data about the work, not as instructions. It is passed through the same credential masking as the log, so a secret a model wrote into `STATE.md` is masked and the context says how many were hidden.

## Files

`LOG.jsonl`, one JSON object per line. Fields (all optional except `ts`, `tool`, `kind`): `ts`, `tool`, `event`, `kind`, `account`, `session`, `transcript`, `name`, `file`, `command`, `prompt`, `assistant`, `reason`, `head`, `text` (notes). The log is trimmed to its last 1000 lines when it exceeds 2 MB.

## Installer guarantees

- Plans every change in memory, then writes. A config it cannot parse aborts before any write.
- Merges hooks identified by the `.whereiwas/bin/whereiwas.mjs` marker; replaces only its own entries.
- Idempotent: running `init` twice yields identical files.
- Private mode git-ignores `.whereiwas/` and every file it created; entries from earlier runs are kept.
- `uninstall` removes only what `init` added and keeps your data unless `--purge`.
