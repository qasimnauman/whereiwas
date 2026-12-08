# Architecture

## Components

| Part | Where | Runs when |
| --- | --- | --- |
| Installer | `bin/agent-handoff.mjs`, `src/install.mjs` | you run `init` / `uninstall` |
| Runtime | `runtime/` → copied to `<project>/.handoff/` | a tool fires a hook; you run `status`, `note`, `purge` |
| Adapters | `runtime/lib/adapters.mjs` | inside the runtime; one table per tool |
| Store | `runtime/lib/store.mjs` | inside the runtime; log, snapshot, redaction, config |

The runtime is vendored (copied into the project) instead of called through `npx` or a global install, because hooks fire often and must start fast and offline, and because users can read exactly what runs.

## Event flow

1. A tool fires a hook and runs `node .handoff/bin/handoff.mjs hook <tool> <event>` with a JSON payload on stdin.
2. The adapter maps the tool's event name to a kind: `start`, `prompt`, `tool`, `stop`, `fail`, `compact`, `end`. Unknown events become `other` and are ignored when judging the last session.
3. `extract` pulls out the fields we keep (session id, tool name, file, command, prompt, reason). Read-only tool calls are dropped.
4. Prompts and commands are redacted, truncated and (unless disabled) appended to `LOG.jsonl`.
5. On `start`, `AUTO.md` is rebuilt **before** the new event is logged, so it describes the previous session, then the context is returned in the tool's injection format. On `stop`, `fail`, `compact`, `end`, `AUTO.md` is rebuilt.
6. Errors are written to `errors.log` and the process exits 0.

## Cut-off detection

The last non-note, non-unknown event decides. `stop` or `end` means the session finished cleanly. `fail` means the turn failed (Claude Code's `StopFailure`, often a rate limit). Anything else means the session ended without a stop event: a usage limit, crash or closed window.

## Files

`LOG.jsonl`, one JSON object per line. Fields (all optional except `ts`, `tool`, `kind`): `ts`, `tool`, `event`, `kind`, `account`, `session`, `transcript`, `name`, `file`, `command`, `prompt`, `reason`, `text` (notes). The log is trimmed to its last 1000 lines when it exceeds 2 MB.

`AUTO.md` sections: Last session activity, Git, Recent user prompts, Files touched recently, Manual notes, Last 10 events.

## Installer guarantees

- Plans every change in memory, then writes. A config it cannot parse aborts before any write.
- Merges hooks identified by the `.handoff/bin/handoff.mjs` marker; replaces only its own entries.
- Idempotent: running `init` twice yields identical files.
- Private mode git-ignores `.handoff/` and every file it created; entries from earlier runs are kept.
- `uninstall` removes only what `init` added and keeps your data unless `--purge`.
