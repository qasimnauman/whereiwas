# Privacy

**whereiwas collects no data. Everything it records stays in your project folder, on your machine, under your control.**

## What is stored, and where

Only inside `<your project>/.whereiwas/`:

| File | Contents | Written by |
| --- | --- | --- |
| `LOG.jsonl` | Timestamped events: tool name, event type, session id, tool and file names, a truncated and redacted copy of prompts (400 chars), shell commands (200 chars) and each turn's final assistant reply (500 chars), failure reasons, the git commit hash at the end of activity, optional account label, local transcript path | hooks |
| `AUTO.md` | Summary built from the log and `git status` | hooks |
| `RECOVERED.md` | After a cut-off session: a short redacted extract (last requests, last reply, files, commands, open todos) from that session's transcript | hooks, or `recover` |
| `STATE.md`, `TASKS.md` | Notes written by your AI tools | your models |
| `errors.log` | Local errors from the script itself | hooks |
| `config.json` | Your own settings (optional) | you |

Installation also adds hook entries to your tools' config files, an instruction block to `AGENTS.md`, and a managed block to `.gitignore`. `whereiwas uninstall` removes them.

**Plugin mode** (installed through a tool's plugin system instead of `whereiwas init`) edits none of your files. On the first run in a project it creates `.whereiwas/` there and appends one line, `.whereiwas/`, to that clone's `.git/info/exclude`, a local file that git never commits. It writes nothing into the plugin's own directory.

On macOS and Linux, files in `.whereiwas/` are created readable by you only (`0600`, directory `0700`).

## What is never done

- **No network access.** The code contains no HTTP, socket, DNS or WebSocket usage.
- **No telemetry, analytics, crash reporting or update checks.**
- **No accounts, no server, no API keys.** There is nothing to sign in to and nothing to send data to.
- **No dependencies and no install-time scripts**, so there is no third-party code running on your machine, and installing the package executes nothing.
- **No reading outside the project, with one exception.** The runtime reads its own `.whereiwas/` folder and runs read-only `git` commands in the project. The exception is recovery: after a session ended without a stop event, it reads the single transcript file that your tool reported in its hook payload (or one you name with `recover --file`) and keeps only the short redacted extract in `RECOVERED.md`. It never scans directories for transcripts and never modifies them.

These are enforced by tests that fail the build if network modules, `fetch`, a dependency or an install script appear: [`test/privacy.test.mjs`](test/privacy.test.mjs). You can also verify it yourself: the whole runtime is about 1,000 lines in [`runtime/`](runtime), and both install styles use it as readable source.

## What does leave your machine

whereiwas itself sends nothing. But your AI tools talk to their providers, and whereiwas feeds them text:

- At session start, `STATE.md`, `TASKS.md`, `AUTO.md` and, after a cut-off session, `RECOVERED.md` are injected into the new session. That text goes to the model provider of **the tool you just opened**, which may be a different provider from the one that wrote it. This is the same as any file an agent reads. Credential-shaped strings are masked first, even if a model wrote them into `STATE.md`.
- Hooks receive the data your tools already process (prompts, file paths, commands). whereiwas stores a trimmed copy locally; it does not forward it.

How the tools and providers handle that data is governed by their own policies, not this project.

## Your controls

- **Stop recording prompts, commands or assistant replies:** `{ "logPrompts": false, "logCommands": false, "logAssistant": false }` in `.whereiwas/config.json`, or `WHEREIWAS_LOG_PROMPTS=0` / `WHEREIWAS_LOG_COMMANDS=0` / `WHEREIWAS_LOG_ASSISTANT=0`.
- **Turn it off for a project or everywhere:** `{ "enabled": false }` in `.whereiwas/config.json`, or `WHEREIWAS_DISABLE=1`. A disabled hook writes nothing and creates no folder. This matters for plugin installs, which record in every project where the plugin is enabled.
- **Share diagnostics without sharing content:** `node .whereiwas/bin/whereiwas.mjs doctor --report` prints event names, counts and (with `WHEREIWAS_DEBUG=1`) the names of payload fields, never prompts, replies, commands, file paths or notes. Debug mode is off by default and records field names only, never their values.
- **Delete everything recorded:** `node .whereiwas/bin/whereiwas.mjs purge` (add `--all` for `STATE.md`, `TASKS.md`, config).
- **Remove the tool:** `whereiwas uninstall --purge`.
- **Keep it off git:** the default install git-ignores all of `.whereiwas/`. `--share` commits only `STATE.md`, `TASKS.md` and the runtime, never the log. `--team` commits each developer's own notes under `.whereiwas/team/` and the runtime, never the log, `AUTO.md` or `config.json`. Git history keeps committed notes, so review them before committing anywhere public.

## Limits of redaction

Prompts and commands are passed through pattern-based masking for common credential shapes (API keys, GitHub and AWS tokens, bearer tokens, `password=` style assignments) before being written. This is best effort, not a guarantee. Do not paste secrets into prompts, and do not put them in `STATE.md` or `TASKS.md`. Use the config switches above if a project handles sensitive data.

## Reporting a problem

If you find any behavior that contradicts this document, treat it as a security issue and follow [SECURITY.md](SECURITY.md).
