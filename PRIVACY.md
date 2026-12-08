# Privacy

**agent-handoff collects no data. Everything it records stays in your project folder, on your machine, under your control.**

## What is stored, and where

Only inside `<your project>/.handoff/`:

| File | Contents | Written by |
| --- | --- | --- |
| `LOG.jsonl` | Timestamped events: tool name, event type, session id, tool and file names, a truncated and redacted copy of prompts (400 chars) and shell commands (200 chars), optional account label, local transcript path | hooks |
| `AUTO.md` | Summary built from the log and `git status` | hooks |
| `STATE.md`, `TASKS.md` | Notes written by your AI tools | your models |
| `errors.log` | Local errors from the script itself | hooks |
| `config.json` | Your own settings (optional) | you |

Installation also adds hook entries to your tools' config files, an instruction block to `AGENTS.md`, and a managed block to `.gitignore`. `agent-handoff uninstall` removes them.

On macOS and Linux, files in `.handoff/` are created readable by you only (`0600`, directory `0700`).

## What is never done

- **No network access.** The code contains no HTTP, socket, DNS or WebSocket usage.
- **No telemetry, analytics, crash reporting or update checks.**
- **No accounts, no server, no API keys.** There is nothing to sign in to and nothing to send data to.
- **No dependencies and no install-time scripts**, so there is no third-party code running on your machine, and installing the package executes nothing.
- **No reading outside the project.** The runtime reads its own `.handoff/` folder and runs read-only `git` commands in the project.

These are enforced by tests that fail the build if network modules, `fetch`, a dependency or an install script appear: [`test/privacy.test.mjs`](test/privacy.test.mjs). You can also verify it yourself: the whole runtime is about 350 lines in [`runtime/`](runtime), and `init` copies it into your project as readable source.

## What does leave your machine

agent-handoff itself sends nothing. But your AI tools talk to their providers, and agent-handoff feeds them text:

- At session start, `STATE.md`, `TASKS.md` and `AUTO.md` are injected into the new session. That text goes to the model provider of **the tool you just opened**, which may be a different provider from the one that wrote it. This is the same as any file an agent reads.
- Hooks receive the data your tools already process (prompts, file paths, commands). agent-handoff stores a trimmed copy locally; it does not forward it.

How the tools and providers handle that data is governed by their own policies, not this project.

## Your controls

- **Stop recording prompts or commands:** `{ "logPrompts": false, "logCommands": false }` in `.handoff/config.json`, or `HANDOFF_LOG_PROMPTS=0` / `HANDOFF_LOG_COMMANDS=0`.
- **Delete everything recorded:** `node .handoff/bin/handoff.mjs purge` (add `--all` for `STATE.md`, `TASKS.md`, config).
- **Remove the tool:** `agent-handoff uninstall --purge`.
- **Keep it off git:** the default install git-ignores all of `.handoff/`. `--share` commits only `STATE.md`, `TASKS.md` and the runtime, never the log. Review `STATE.md` before committing it anywhere public.

## Limits of redaction

Prompts and commands are passed through pattern-based masking for common credential shapes (API keys, GitHub and AWS tokens, bearer tokens, `password=` style assignments) before being written. This is best effort, not a guarantee. Do not paste secrets into prompts, and do not put them in `STATE.md` or `TASKS.md`. Use the config switches above if a project handles sensitive data.

## Reporting a problem

If you find any behavior that contradicts this document, treat it as a security issue and follow [SECURITY.md](SECURITY.md).
