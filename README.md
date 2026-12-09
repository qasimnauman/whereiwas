# whereiwas

> Where was I? Your AI coding session, picked up in any tool or account.

Keep working when you hit a usage limit. `whereiwas` keeps one record of what you were doing in a project, so you can continue in a different AI coding tool or on a different account without re-explaining anything.

- **Local only.** Nothing is sent anywhere. No telemetry, no network code, no dependencies. See [PRIVACY.md](PRIVACY.md).
- **Tool neutral.** Works with Claude Code, Codex CLI, Gemini CLI, Cursor and [omp](https://github.com/can1357/oh-my-pi).
- **Plain files.** State is Markdown and JSONL inside the project's `.whereiwas/` folder. Read it, edit it, delete it.

> Status: **alpha**. The core is covered by tests, and transcript recovery was checked against a real Claude Code transcript. The omp plugin has been run end to end; the other integrations are built to each tool's documentation but not yet verified in real sessions. `doctor` tells you what each tool has actually delivered on your machine. See [docs/tools.md](docs/tools.md).

## The problem

You are deep in a task when the 5-hour or weekly limit hits. You switch to another account or tool, and it knows nothing: what you were building, what is half-done, what is next. Chat history does not travel between tools.

## How it works

```mermaid
flowchart LR
  A[Claude Code] -- hook events --> H[.whereiwas/bin/whereiwas.mjs]
  B[Codex / Gemini / Cursor / omp] -- hook events --> H
  H --> L[(LOG.jsonl)]
  H --> U[AUTO.md]
  T[(tool transcript)] -- read only after a cut-off --> R[RECOVERED.md]
  M[models] -- write --> S[STATE.md + TASKS.md]
  S --> C[session start context]
  U --> C
  R --> C
  C --> N[next tool or account]
```

- **Hooks record facts** (cheap, deterministic, no model tokens): which tool was last active, files touched, recent prompts, each turn's final reply, git state, and whether the last session ended cleanly or was cut off.
- **Models record intent** in `STATE.md` and `TASKS.md`: goal, current task, next steps, decisions. The installed `AGENTS.md` block and the `whereiwas` skill tell them when to update it.
- **After a hard cutoff** the model never got to write anything, so the next session rebuilds what it can from the dead session's own transcript: last requests, files edited, commands run, open todos. That extract is marked untrusted.
- **At session start** the hook injects all of it into the new session, whichever tool or account you opened.

What the next session is told, beyond your notes:

| Signal | Meaning |
| --- | --- |
| Ended cleanly: NO | The last session had no stop event: a usage limit, crash or closed window. Or a failed turn with its type (`rate_limit`, `billing_error`, ...) |
| Drift since last session | Commits made since then, and the files they changed |
| STATE.md freshness | Edits recorded after `STATE.md` was last written, so it is probably stale |
| Failure ledger | Which tool and account hit failures or limits, how often, and when |
| Last assistant message | The model's own last words, so you see where it said it was |

## Install

Two ways. Both are local-only and use the same runtime. Requires Node.js 20 or newer.

### As a plugin (once, for every project)

| Tool | Commands |
| --- | --- |
| Claude Code | `/plugin marketplace add qasimnauman/whereiwas` then `/plugin install whereiwas@whereiwas` |
| omp | `omp plugin marketplace add qasimnauman/whereiwas` then `omp plugin install whereiwas@whereiwas` |
| Codex CLI | `codex plugin marketplace add qasimnauman/whereiwas`, install from `/plugins`, then trust the hooks in `/hooks` |

Only the omp plugin has been run end to end so far. Details, Gemini CLI and Cursor: [docs/plugins.md](docs/plugins.md).

### In one project (all five tools)

Until the package is published, run it from a clone:

```sh
git clone https://github.com/qasimnauman/whereiwas.git
node whereiwas/bin/whereiwas.mjs init --dir /path/to/your/project
```

Once published: `npx whereiwas init` inside your project.

```sh
whereiwas init [--tools claude,codex,gemini,cursor,omp] [--share] [--dir <path>]
whereiwas uninstall [--purge] [--dir <path>]
```

`init` is safe to re-run. It merges into existing hook configs without overwriting your own hooks, refuses to touch a config it cannot parse, and changes nothing until every file has been planned.

**Codex only:** open `/hooks` once and trust the project hooks, or Codex skips them. Start Codex, Gemini CLI and Cursor from the project root.

### Private vs shared

| | Private (default) | `--share` |
| --- | --- | --- |
| `.whereiwas/` and generated configs | git-ignored, stay on your machine | committed, so teammates get the same setup |
| `STATE.md`, `TASKS.md` | git-ignored | committed |
| `LOG.jsonl`, `AUTO.md`, `RECOVERED.md` | git-ignored | git-ignored |
| Claude Code hooks go to | `.claude/settings.local.json` | `.claude/settings.json` |

Shared mode puts your task notes in git. Do not use it in a public repository unless you are happy for `STATE.md` to be public.

## Use

Mostly nothing: hooks run automatically. Commands inside the project:

```sh
node .whereiwas/bin/whereiwas.mjs status                 # refresh AUTO.md and print the full handoff context
node .whereiwas/bin/whereiwas.mjs doctor                 # which tools have really delivered events; privacy and secret checks
node .whereiwas/bin/whereiwas.mjs recover [--file <p>]   # rebuild RECOVERED.md from a transcript on demand
node .whereiwas/bin/whereiwas.mjs limit codex --account work --resets "19:00"   # record a limit a tool did not report
node .whereiwas/bin/whereiwas.mjs note "why I stopped"
node .whereiwas/bin/whereiwas.mjs purge [--all]          # delete recorded data (--all: also STATE.md, TASKS.md, config)
```

Set `WHEREIWAS_ACCOUNT=work` (any label) before launching a tool to record which account was active. Nothing detects the account automatically.

Switching tools without hooks (a web chat, for example)? Paste the output of `status`.

## Configuration

Optional `.whereiwas/config.json`:

```json
{ "logPrompts": false, "logCommands": false, "logAssistant": false }
```

All default to `true`. The environment variables `WHEREIWAS_LOG_PROMPTS=0`, `WHEREIWAS_LOG_COMMANDS=0` and `WHEREIWAS_LOG_ASSISTANT=0` override the file.

Verifying an integration? Set `WHEREIWAS_DEBUG=1` (or `"debug": true`) to also record the **names** of the payload fields each tool sends, then run `doctor --report` for a shareable report with no prompts, replies, commands or paths. See [docs/testing.md](docs/testing.md).

## Limitations

- Recovery reads transcripts, whose formats are private to each tool and can change. The Claude Code parser was checked on a real transcript; Codex and Gemini parsing is best effort and unverified. Recovery gives facts (requests, files, commands), not the reasoning behind them.
- A usage limit is detected indirectly: a session with no stop event, or Claude Code's typed `StopFailure`. Other tools may not report it, so use `limit` to record it. Reset times are not available from the tools; you can pass one by hand.
- Secret redaction is best effort pattern matching. It will miss secrets with unusual shapes, and can mask harmless text such as `token: refresh`.
- Injecting context sends your `STATE.md` to whichever provider runs the next session, exactly like any file an agent reads.

## Documentation

- [PRIVACY.md](PRIVACY.md): what is stored, where, and how the no-data-collection promise is enforced
- [docs/architecture.md](docs/architecture.md): components, data flow, file formats
- [docs/plugins.md](docs/plugins.md): install as a plugin in Claude Code, omp, Codex or Gemini CLI
- [docs/tools.md](docs/tools.md): per-tool integration and verification status
- [docs/testing.md](docs/testing.md): how to test an integration in a real session and what to share
- [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
