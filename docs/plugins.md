# Install as a plugin

Instead of running `whereiwas init` in each project, install whereiwas once as a plugin. The hooks and the skill then work in every project where the plugin is enabled. Nothing else changes: it is the same local-only runtime, and it writes only to `.whereiwas/` in the project you are working in.

| Tool | Install | Status |
| --- | --- | --- |
| Claude Code | `/plugin marketplace add qasimnauman/whereiwas`, then `/plugin install whereiwas@whereiwas` | **Verified.** The marketplace add and install commands were run against the GitHub repository and worked. The plugin files were also run end to end in real sessions by loading them with `--plugin-dir`: events recorded, context injected, data folder created and git-excluded, no duplicate events beside a project install |
| omp | `omp plugin marketplace add qasimnauman/whereiwas`, then `omp plugin install whereiwas@whereiwas` (add `--scope project` to limit it to one project) | **Verified.** The marketplace add and install commands were run against the GitHub repository and worked. The plugin was also run end to end in a scratch project: events recorded, data folder created and git-excluded, no duplicate events |
| Codex CLI | `codex plugin marketplace add qasimnauman/whereiwas`, install it from `/plugins`, then **trust its hooks in `/hooks`** | Built to the plugin documentation. **Not run.** Codex documents `${PLUGIN_ROOT}` in hook commands for POSIX shells; Windows is unconfirmed |
| Gemini CLI | Needs a separate build, see below | Built to the extension documentation. **Not run** |
| Cursor | Not offered as a plugin; use `npx github:qasimnauman/whereiwas init --tools cursor` | See below |

You can also add a local clone as the marketplace, for example `omp plugin marketplace add /path/to/whereiwas`.

## What plugin mode does

- **Where data goes.** `<project>/.whereiwas/`. The project is `CLAUDE_PROJECT_DIR` or `WHEREIWAS_PROJECT` if set, otherwise the nearest parent directory (starting at the current one) that has a `.git` or `.whereiwas` folder.
- **First run in a project.** The folder is created with `STATE.md` and `TASKS.md` templates. If the project is a git repository, `.whereiwas/` is added to `.git/info/exclude`, which is local to your clone and is never committed. Tracked files, including `.gitignore`, are not touched. Nothing is written into the plugin's own directory.
- **No `AGENTS.md` block.** A plugin cannot edit your files, so the session-start context carries a `CLI:` line with the exact script path and a short protocol telling the model when to update `STATE.md` and `TASKS.md`. The bundled `whereiwas` skill covers the same ground.
- **A project install wins.** If a project also ran `whereiwas init`, the plugin copy does nothing there, so events are never recorded twice.
- **Opting out.** Per project: `{ "enabled": false }` in `.whereiwas/config.json`. Everywhere: `WHEREIWAS_DISABLE=1`. A disabled hook writes nothing and creates no folder.
- **Recording in every project.** An enabled plugin records in every project you open. To limit it, install it at project scope (Claude Code and omp both support that), or disable it per project as above.

## Cursor

The plugin documentation for Cursor (now documented as Grok Build) loads `hooks/hooks.json` from a plugin by default. In this repository that file is the Claude Code hook file, so a Cursor plugin would also run Claude-labelled hooks and record every event twice. Use the project installer for Cursor: `whereiwas init --tools cursor`.

## Gemini CLI extension

Gemini CLI requires `hooks/hooks.json` at the extension root, the same file name Claude Code uses, with different event names. They cannot share a directory, so the Gemini extension is built separately:

```sh
node scripts/build-plugin.mjs --gemini ./dist/whereiwas      # self-contained extension directory
```

Publish that directory as its own branch (for example `gemini`) and install it with `gemini extensions install https://github.com/qasimnauman/whereiwas --ref gemini`. Gemini's own docs describe the hook file as living in the extension's `hooks/hooks.json`; the wrapper shape inside the file is assumed to match its settings format.

## For maintainers

`hooks/hooks.json` (Claude Code) and `hooks/codex.json` (Codex) are generated from the same event table the project installer uses, so the two install styles cannot drift:

```sh
npm run build:plugin     # regenerate
npm run check:plugin     # fail if they are out of date (also enforced by the test suite)
```

Layout:

| Path | Used by |
| --- | --- |
| `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` | Claude Code, and omp (it reads Claude-format marketplaces) |
| `plugin.json` (portable Agent Plugins manifest, hooks under `extensions.com.openai`) | Codex |
| `.agents/plugins/marketplace.json` | Codex |
| `hooks/hooks.json` | Claude Code |
| `hooks/codex.json` | Codex |
| `hooks/omp.ts`, `package.json` `omp.extensions` | omp |
| `skills/whereiwas/SKILL.md` | all of the above, and copied by `whereiwas init` |
| `runtime/` | the hooks call the runtime; the first run copies the templates in `runtime/templates/` |

## Uninstall

Remove the plugin with the tool's own command. To delete what it recorded, run the CLI's `purge --all` in each project, or delete `.whereiwas/` and the `.whereiwas/` line in `.git/info/exclude`.
