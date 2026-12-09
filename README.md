<div align="center">

# whereiwas

**Hit a usage limit mid-task? Pick up exactly where you were, in any AI coding tool or account.**

[![CI](https://github.com/qasimnauman/whereiwas/actions/workflows/ci.yml/badge.svg)](https://github.com/qasimnauman/whereiwas/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933.svg)](package.json)
[![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)
[![Status: alpha](https://img.shields.io/badge/status-alpha-orange.svg)](#status)

Claude Code · Codex CLI · Gemini CLI · Cursor · [omp](https://github.com/can1357/oh-my-pi)

</div>

---

You are deep in a task when the 5-hour or weekly limit hits. You switch to another account or another tool, and it knows nothing: what you were building, what is half-done, what is next. Chat history does not travel between tools, so you spend the next ten minutes re-explaining.

**whereiwas keeps one record of the work, inside your project, and hands it to whichever tool or account you open next.** No command to run, nothing to paste, nothing sent anywhere.

## What the next session is told

The moment a new session starts, whereiwas injects this (illustrative, trimmed):

```text
# Handoff context (from .whereiwas/)

## STATE.md
Goal:          Move the billing API from REST polling to webhooks.
Current task:  Add signature verification to the webhook handler (src/webhooks/verify.ts).
Next steps:    1. Finish verify.ts and wire it into the route
               2. Add tests for replayed and tampered payloads
Decisions:     HMAC-SHA256 over the raw body, because the provider signs the unparsed payload

## Last session activity
- Tool: claude
- Ended cleanly: NO: cut off mid-work (usage limit, crash, or closed window).
  Verify the working tree before trusting STATE.md

## Drift since last session
- 2 commit(s) since the last recorded session activity (claude).
- Files changed by those commits: src/webhooks/route.ts, src/webhooks/types.ts

## STATE.md freshness
- 2 edit event(s) were recorded after STATE.md was last written. It is probably stale: update it.

## Files touched recently
- src/webhooks/route.ts
- src/webhooks/verify.ts
```

The model that opens next knows the goal, the half-finished file, that the last session died mid-work, and that the notes may be out of date. It continues instead of starting over.

## Why it holds up when a session dies

A limit or a crash usually hits *before* the model can write its notes. whereiwas does not depend on that.

- **Hooks record facts** (cheap, deterministic, no model tokens): which tool was last active, the files it touched, recent prompts, each turn's final reply, git state, and whether the session ended cleanly.
- **Models record intent** in `STATE.md` and `TASKS.md`: goal, current task, next steps, decisions. A skill and an `AGENTS.md` block tell them when to update it.
- **After a hard cut-off** the next session rebuilds what it can from the dead session's own transcript: last requests, files edited, commands run, open todos. That extract is marked untrusted.
- **Drift and staleness checks** compare the notes with the working tree, so a stale `STATE.md` is flagged instead of believed.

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

## Features

- **Cross-tool and cross-account handoff.** Start in one tool, finish in another, or move to a second account on the same tool.
- **Cut-off detection.** A session with no stop event, or Claude Code's typed `StopFailure` (`rate_limit`, `billing_error`, ...), is reported as not ended cleanly.
- **Transcript recovery.** `RECOVERED.md` is rebuilt from the dead session's transcript: requests, files, commands.
- **Failure ledger.** Which tool and account hit failures or limits, how often, and when.
- **Team mode.** Each developer keeps their own notes under `.whereiwas/team/<name>/`, so several people work at once with no merge conflicts, and each session sees what teammates are doing.
- **Plugin or project install.** One plugin for every project, or a vendored runtime committed with a single project.
- **`doctor`.** Shows which tools have actually delivered events on your machine, whether recorded data is git-ignored, and whether any note looks like it holds a secret. `doctor --report` prints a content-free diagnostic you can share.

## Quick start

1. **Install** once as a plugin, or in a single project (below).
2. **Work as usual.** Hooks run on their own. Your tool's model keeps `STATE.md` and `TASKS.md` current.
3. **When a limit hits,** open another tool or account in the same project. It is handed the state automatically.

## Install

Requires Node.js 20 or newer. Both routes use the same local-only runtime.

### As a plugin (once, for every project)

| Tool | Commands |
| --- | --- |
| Claude Code | `/plugin marketplace add qasimnauman/whereiwas` then `/plugin install whereiwas@whereiwas` |
| omp | `omp plugin marketplace add qasimnauman/whereiwas` then `omp plugin install whereiwas@whereiwas` |
| Codex CLI | `codex plugin marketplace add qasimnauman/whereiwas`, install from `/plugins`, then trust the hooks in `/hooks` |
| Gemini CLI | needs a separate build, see [docs/plugins.md](docs/plugins.md) |
| Cursor | not a plugin: use the project install below |

A plugin records in **every project you open**. Add `--scope project` (Claude Code, omp) to limit it, or opt a project out with `{ "enabled": false }` in its `.whereiwas/config.json`. It creates `.whereiwas/` on first use, adds it to `.git/info/exclude` (local to your clone, never committed) and edits none of your files. Details: [docs/plugins.md](docs/plugins.md).

### In one project (all five tools)

```sh
npx github:qasimnauman/whereiwas init
```

Pin a release with `npx github:qasimnauman/whereiwas#v0.1.0 init`, or run it from a clone:

```sh
git clone https://github.com/qasimnauman/whereiwas.git
node whereiwas/bin/whereiwas.mjs init --dir /path/to/your/project
```

```sh
whereiwas init [--tools claude,codex,gemini,cursor,omp] [--share | --team] [--dir <path>]
whereiwas uninstall [--purge] [--dir <path>]
```

`init` is safe to re-run. It merges into existing hook configs without overwriting your own hooks, refuses to touch a config it cannot parse, and changes nothing until every file has been planned. If a project has both a project install and the plugin, the plugin copy does nothing there, so events are never recorded twice.

**Codex only:** open `/hooks` once and trust the hooks, or Codex skips them. Start Codex, Gemini CLI and Cursor from the project root.

## Private, shared or team

| | Private (default) | `--share` | `--team` |
| --- | --- | --- | --- |
| Runtime and generated configs | git-ignored, stay on your machine | committed | committed |
| Notes | `STATE.md`, `TASKS.md`: git-ignored | one committed set for the project | `.whereiwas/team/<you>/`: committed, one folder per developer |
| `LOG.jsonl`, `AUTO.md`, `RECOVERED.md`, `config.json` | git-ignored | git-ignored | git-ignored |
| Claude Code hooks go to | `.claude/settings.local.json` | `.claude/settings.json` | `.claude/settings.json` |
| Good for | you alone | handing work to a colleague, one after another | several people working at the same time |

`--share` is a sequential handoff, not concurrent work: there is one `STATE.md`, and two people editing it at once get a git conflict. `--team` gives every developer their own files, so merges never conflict, and each session sees a short summary of what each teammate is doing. Teammates just pull; their own folder is created on first use. Details and limits: [docs/team.md](docs/team.md).

Both commit your task notes, and git history keeps them. Do not use either in a public repository unless you are happy for the notes to be public.

## Privacy and trust

whereiwas runs inside your agent's hooks, so what it does has to be easy to check.

- **Local only.** No network code, no telemetry, no analytics. Everything is Markdown and JSONL in `.whereiwas/`.
- **Enforced by tests, not just stated.** [`test/privacy.test.mjs`](test/privacy.test.mjs) fails the build if a network module, `fetch`, a dependency or an install script appears.
- **Zero dependencies.** Node.js built-ins only. The whole runtime is about 1,000 lines of readable JavaScript in [`runtime/`](runtime), and it is the same source that runs: no build step, no minified bundle.
- **Never breaks your tool.** Every hook failure is caught, logged locally and exits 0, so a bug cannot block your session.
- **Secrets are masked.** Credential-shaped strings are masked before anything is written or injected, and `doctor` warns about notes that contain one. This is best-effort pattern matching, not a guarantee.
- **You control what is recorded.** Turn off prompts, commands or replies individually, disable it per project or globally, and delete everything with one command.
- **Tested on Windows, macOS and Linux** across Node 20, 22 and 24 in CI.

What is stored, where, and every limit of the redaction: [PRIVACY.md](PRIVACY.md). Report a vulnerability privately via [SECURITY.md](SECURITY.md).

## Supported tools

| Tool | Plugin | Project install | Context injected at start | Transcript recovery | Verified in a real session |
| --- | --- | --- | --- | --- | --- |
| Claude Code | yes | yes | yes | yes | project install, plugin (installed from the GitHub marketplace) and team mode; usage-limit event not triggered |
| omp | yes | yes | no (the model is told to read the files) | no | project install and plugin (installed from the GitHub marketplace) |
| Codex CLI | yes | yes | yes | best effort | not yet |
| Gemini CLI | separate build | yes | yes | best effort | not yet |
| Cursor | no | yes | yes (field name assumed) | no | not yet |

"Verified" means run in a real session through the tool's headless mode, not its interactive screen. Everything else is built to the tool's documentation. See [docs/tools.md](docs/tools.md), and [docs/testing.md](docs/testing.md) if you want to check a tool on your machine and send back a content-free `doctor --report`.

## Everyday use

Mostly nothing: hooks run automatically. The commands below use `<cli>` for the runtime script: `node .whereiwas/bin/whereiwas.mjs` in a project install, or the path on the `CLI:` line of the session-start context for a plugin (you can also just ask the model to run it).

```sh
<cli> status                                        # refresh AUTO.md and print the full handoff context
<cli> doctor                                        # which tools delivered events; privacy and secret checks
<cli> doctor --report                               # shareable diagnostic: event names and counts, no content
<cli> note "why I stopped"                          # record a manual note
<cli> limit codex --account work --resets "19:00"  # record a limit a tool did not report
<cli> recover [--file <path>]                       # rebuild RECOVERED.md from a transcript on demand
<cli> team                                          # team mode: who is working on what
<cli> purge [--all]                                 # delete recorded data (--all: also STATE.md, TASKS.md, config)
```

Set `WHEREIWAS_ACCOUNT=work` (any label) before launching a tool to record which account was active. Nothing detects the account automatically. Moving to a tool without hooks, such as a web chat? Paste the output of `<cli> status`.

<details>
<summary><strong>Configuration</strong></summary>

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

</details>

<details>
<summary><strong>Uninstall and delete your data</strong></summary>

- **Project install:** `whereiwas uninstall` removes the hooks, skill and managed blocks and keeps your notes. Add `--purge` to delete `.whereiwas/` too.
- **Plugin:** remove it with the tool's own command, then run `<cli> purge --all` in each project (or delete `.whereiwas/` and the `.whereiwas/` line in `.git/info/exclude`).

</details>

## FAQ

**Does it send my code or prompts anywhere?**
No. There is no network code in the runtime, and a test fails the build if any is added. Injecting context does hand your `STATE.md` to whichever provider runs the next session, exactly like any file an agent reads.

**Does it cost tokens?**
The hooks use none. The session-start context is capped at roughly 14,000 characters (notes, activity summary and any recovered extract), plus up to 5,000 for teammates in team mode, and your tool counts it like any other context.

**Does it detect which account I am on?**
No. Set `WHEREIWAS_ACCOUNT` yourself if you want accounts labelled in the log.

**Does it need git?**
No. Without git, the drift and ignore checks are skipped and everything else works.

**What if the model never updates `STATE.md`?**
The hooks still record activity, and after a cut-off the transcript extract fills the gap. The `STATE.md freshness` section tells the next session that the notes are stale.

## Status

whereiwas is **alpha**. The core is covered by an automated test suite that runs on every push. Claude Code and omp have been run end to end in real sessions; Codex CLI, Gemini CLI and Cursor are built to each tool's documentation and are not verified yet. Known limits:

- Recovery reads transcripts, whose formats are private to each tool and can change. The Claude Code parser was checked against a real transcript; Codex and Gemini parsing is best effort. Recovery gives facts (requests, files, commands), not the reasoning behind them.
- A usage limit is detected indirectly: a session with no stop event, or Claude Code's typed `StopFailure`. Other tools may not report it, so use `limit` to record it. Reset times are not available from the tools; you can pass one by hand.
- Secret masking is pattern matching. It will miss secrets with unusual shapes, and can mask harmless text such as `token: refresh`.

If something does not behave as documented, run `<cli> doctor --report` and open an issue with the output. It contains no prompts, replies, commands or paths.

## Documentation

- [PRIVACY.md](PRIVACY.md): what is stored, where, and how the no-data-collection promise is enforced
- [docs/plugins.md](docs/plugins.md): install as a plugin in Claude Code, omp, Codex or Gemini CLI
- [docs/tools.md](docs/tools.md): per-tool integration and verification status
- [docs/team.md](docs/team.md): team mode, several people in one repository
- [docs/testing.md](docs/testing.md): check an integration in a real session and what to share
- [docs/architecture.md](docs/architecture.md): components, data flow, file formats
- [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md), [CHANGELOG.md](CHANGELOG.md)

## License

[MIT](LICENSE)
