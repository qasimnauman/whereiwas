# whereiwas

> Where was I? Your AI coding session, picked up in any tool or account.

Keep working when you hit a usage limit. `whereiwas` keeps one record of what you were doing in a project, so you can continue in a different AI coding tool or on a different account without re-explaining anything.

- **Local only.** Nothing is sent anywhere. No telemetry, no network code, no dependencies. See [PRIVACY.md](PRIVACY.md).
- **Tool neutral.** Works with Claude Code, Codex CLI, Gemini CLI, Cursor and [omp](https://github.com/can1357/oh-my-pi).
- **Plain files.** State is Markdown and JSONL inside the project's `.whereiwas/` folder. Read it, edit it, delete it.

> Status: **alpha**. The core is covered by tests. Claude Code (project install, plugin and team mode) and omp (project install and plugin) have been run end to end in real sessions; Codex CLI, Gemini CLI and Cursor are built to each tool's documentation but not yet verified. `doctor` tells you what each tool has actually delivered on your machine. See [docs/tools.md](docs/tools.md).

## The problem

You are deep in a task when the 5-hour or weekly limit hits. You switch to another account or tool, and it knows nothing: what you were building, what is half-done, what is next. Chat history does not travel between tools.

## Quick start

1. **Install** it once as a plugin, or in a single project: see [Install](#install).
2. **Work as usual.** Hooks record what happens. Your tool's model updates `STATE.md` and `TASKS.md` as it goes.
3. **When a limit hits,** open another tool or account in the same project. It is handed the state automatically and continues from it. No command needed.

Optional: tell it why you stopped with `<cli> note "hit the weekly limit"`, or record a limit your tool did not report with `<cli> limit codex --account work`. (`<cli>` is explained in [Use](#use).)

## How it works

```mermaid
flowchart LR
  A[Claude Code] -- hook events --> H[whereiwas runtime]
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
- **Models record intent** in `STATE.md` and `TASKS.md`: goal, current task, next steps, decisions. The session-start context, the `whereiwas` skill and (in a project install) an `AGENTS.md` block tell them when to update it.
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

Requires Node.js 20 or newer. Two ways, using the same local-only runtime.

### As a plugin (once, for every project)

| Tool | Commands |
| --- | --- |
| Claude Code | `/plugin marketplace add qasimnauman/whereiwas` then `/plugin install whereiwas@whereiwas` |
| omp | `omp plugin marketplace add qasimnauman/whereiwas` then `omp plugin install whereiwas@whereiwas` |
| Codex CLI | `codex plugin marketplace add qasimnauman/whereiwas`, install from `/plugins`, then trust the hooks in `/hooks` |
| Gemini CLI | needs a separate build, see [docs/plugins.md](docs/plugins.md) |
| Cursor | not a plugin: use the project install below |

A plugin records in **every project you open**. Add `--scope project` (Claude Code, omp) to limit it, or opt a project out with `{ "enabled": false }` in its `.whereiwas/config.json`. On first use in a project it creates `.whereiwas/` and adds it to `.git/info/exclude` (local to your clone, never committed). It edits none of your files. Details: [docs/plugins.md](docs/plugins.md).

### In one project (all five tools)

Run the installer inside your project (not published to npm; `npx` fetches it from GitHub):

```sh
npx github:qasimnauman/whereiwas init
```

Add `#v0.1.0` to pin a release: `npx github:qasimnauman/whereiwas#v0.1.0 init`. Or use a clone:

```sh
git clone https://github.com/qasimnauman/whereiwas.git
node whereiwas/bin/whereiwas.mjs init --dir /path/to/your/project
```

Options (`whereiwas` below stands for either command above):

```sh
whereiwas init [--tools claude,codex,gemini,cursor,omp] [--share | --team] [--dir <path>]
whereiwas uninstall [--purge] [--dir <path>]
```

`init` is safe to re-run. It merges into existing hook configs without overwriting your own hooks, refuses to touch a config it cannot parse, and changes nothing until every file has been planned. If a project has both a project install and the plugin, the plugin copy does nothing there, so events are not recorded twice.

**Codex only:** open `/hooks` once and trust the hooks (project or plugin), or Codex skips them. Start Codex, Gemini CLI and Cursor from the project root.

#### Private, shared or team (project install)

| | Private (default) | `--share` | `--team` |
| --- | --- | --- | --- |
| `.whereiwas/` runtime and generated configs | git-ignored, stay on your machine | committed | committed |
| Notes | `STATE.md`, `TASKS.md`: git-ignored | `STATE.md`, `TASKS.md`: committed, one set for the project | `.whereiwas/team/<you>/`: committed, one folder per developer |
| `LOG.jsonl`, `AUTO.md`, `RECOVERED.md`, `config.json` | git-ignored | git-ignored | git-ignored |
| Claude Code hooks go to | `.claude/settings.local.json` | `.claude/settings.json` | `.claude/settings.json` |
| Good for | you alone | handing work to a colleague, one after another | several people working at the same time |

**`--share` is a sequential handoff, not concurrent work.** There is one `STATE.md`. If two people edit it at the same time, git reports a conflict. Use `--team` for that.

**`--team`** gives each developer their own `STATE.md` and `TASKS.md` under `.whereiwas/team/<name>/`, so merges never conflict. At session start each developer's tool sees its own notes plus a short summary of what each teammate is doing, and `<cli> team` lists everyone. The name comes from `WHEREIWAS_USER`, else `git config user.name`. Teammates just pull; their own folder is created the first time they start a session. Details and limits: [docs/team.md](docs/team.md).

Both put your task notes in git, and git history keeps them. Do not use either in a public repository unless you are happy for the notes to be public.

## Which tools

| Tool | Plugin | Project install | Context injected at start | Transcript recovery | Verified |
| --- | --- | --- | --- | --- | --- |
| Claude Code | yes | yes | yes | yes | project install, plugin and team mode run in real sessions; usage-limit event not triggered |
| omp | yes | yes | no (the model is told to read the files) | no | project install and plugin run in real sessions |
| Codex CLI | yes | yes | yes | best effort | no |
| Gemini CLI | separate build | yes | yes | best effort | no |
| Cursor | no | yes | yes (field name assumed) | no | no |

"Verified" means run in a real session, using the tool's headless mode, not its interactive screen. Everything else is built to the tool's documentation. See [docs/tools.md](docs/tools.md) and the step-by-step check in [docs/testing.md](docs/testing.md).

## Use

Mostly nothing: hooks run automatically. The commands below use `<cli>` for the runtime script:

- project install: `node .whereiwas/bin/whereiwas.mjs`
- plugin: the path on the `CLI:` line of the session-start context. You can also just ask the model to run it.

```sh
<cli> status                                    # refresh AUTO.md and print the full handoff context
<cli> doctor                                    # which tools have really delivered events; privacy and secret checks
<cli> doctor --report                           # shareable diagnostic: event names and counts only, no content
<cli> recover [--file <path>]                   # rebuild RECOVERED.md from a transcript on demand
<cli> limit codex --account work --resets "19:00"   # record a limit a tool did not report
<cli> note "why I stopped"
<cli> team                                      # team mode: who is working on what
<cli> purge [--all]                             # delete recorded data (--all: also STATE.md, TASKS.md, config)
```

Set `WHEREIWAS_ACCOUNT=work` (any label) before launching a tool to record which account was active. Nothing detects the account automatically.

Switching to a tool without hooks, such as a web chat? Paste the output of `<cli> status`.

## Configuration

Optional `.whereiwas/config.json`. Every setting also has an environment variable, which wins over the file.

| Setting | Environment | Default | Effect |
| --- | --- | --- | --- |
| `enabled` | `WHEREIWAS_DISABLE=1` turns it off | on | Off: every hook does nothing and writes nothing |
| `logPrompts` | `WHEREIWAS_LOG_PROMPTS=0` | on | Stop recording your prompts |
| `logCommands` | `WHEREIWAS_LOG_COMMANDS=0` | on | Stop recording shell commands |
| `logAssistant` | `WHEREIWAS_LOG_ASSISTANT=0` | on | Stop recording each turn's final reply |
| `debug` | `WHEREIWAS_DEBUG=1` | off | Also record the **names** (never values) of payload fields, for `doctor --report` |
| | `WHEREIWAS_ACCOUNT=<label>` | none | Label the active account in the log |
| | `WHEREIWAS_PROJECT=<dir>` | auto | Plugin mode: force the project directory |
| | `WHEREIWAS_USER=<name>` | git user.name | Team mode: your folder name under `.whereiwas/team/` |

Example: `{ "logPrompts": false, "logCommands": false, "logAssistant": false }`.

## Uninstall and delete your data

- **Project install:** `whereiwas uninstall` removes the hooks, skill and managed blocks and keeps your notes. Add `--purge` to delete `.whereiwas/` too.
- **Plugin:** remove it with the tool's own command, then run `<cli> purge --all` in each project (or delete `.whereiwas/` and the `.whereiwas/` line in `.git/info/exclude`).

## Limitations

- Recovery reads transcripts, whose formats are private to each tool and can change. The Claude Code parser was checked on a real transcript; Codex and Gemini parsing is best effort and unverified. Recovery gives facts (requests, files, commands), not the reasoning behind them.
- A usage limit is detected indirectly: a session with no stop event, or Claude Code's typed `StopFailure`. Other tools may not report it, so use `limit` to record it. Reset times are not available from the tools; you can pass one by hand.
- Secret redaction is best effort pattern matching. It will miss secrets with unusual shapes, and can mask harmless text such as `token: refresh`.
- Injecting context sends your `STATE.md` to whichever provider runs the next session, exactly like any file an agent reads.

## Documentation

- [PRIVACY.md](PRIVACY.md): what is stored, where, and how the no-data-collection promise is enforced
- [docs/plugins.md](docs/plugins.md): install as a plugin in Claude Code, omp, Codex or Gemini CLI
- [docs/tools.md](docs/tools.md): per-tool integration and verification status
- [docs/team.md](docs/team.md): team mode, several people in one repository
- [docs/testing.md](docs/testing.md): how to test an integration in a real session and what to share
- [docs/architecture.md](docs/architecture.md): components, data flow, file formats
- [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
