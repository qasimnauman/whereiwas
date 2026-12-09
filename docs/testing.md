# Testing an integration in a real session

Claude Code and omp have been run this way. Codex CLI, Gemini CLI and Cursor are built from the tool's documentation and have not been run end to end yet. This is how to check one, and what to share. It takes about 10 minutes per tool.

## What you can safely share

`doctor --report` prints only event names, counts, which fields were parsed, and the **names** (never values) of the payload fields the tool sent. It never contains prompts, replies, commands, file paths, transcript paths or notes. Do not share `LOG.jsonl`, `AUTO.md`, `RECOVERED.md` or `errors.log`.

## Set up a scratch project

```sh
mkdir whereiwas-test && cd whereiwas-test
git init -b main && echo "# test" > README.md && git add . && git -c user.name=t -c user.email=t@example.com commit -m init
node <path-to-clone>/bin/whereiwas.mjs init
echo '{ "debug": true }' > .whereiwas/config.json    # records payload field names only
```

Optionally label the account: `set WHEREIWAS_ACCOUNT=work` (PowerShell: `$env:WHEREIWAS_ACCOUNT="work"`) before starting a tool.

## The test, for each tool

Start the tool **from the project root** and complete these steps.

1. **Check the hooks loaded** (tool-specific, below).
2. **Send:** `Create hello.txt containing the word hello, then change it to hello world.`
3. **Exit the tool normally.**
4. **Run:** `node .whereiwas/bin/whereiwas.mjs doctor --report`. A working integration shows `Lifecycle seen: start, prompt, tool, stop`.
5. **Open a new session in the same tool and send:** `Without reading any files, list the section headings of the handoff context you were given at session start.` Expected headings include `STATE.md`, `TASKS.md`, `Last session activity`, `Drift since last session`.
6. **Cut-off test (once per tool).** Send `Create files f1.txt to f5.txt, one at a time, with a short pause between each`, then **close the terminal window while it works** (do not type exit). Open a *different* tool and ask the question from step 5. Expected: `Ended cleanly: NO: cut off mid-work`. If the first tool was Claude Code or Codex, a `RECOVERED` section listing the last request and files should also appear.

## Tool-specific setup

| Tool | Start | Check hooks loaded | Notes |
| --- | --- | --- | --- |
| Claude Code | `claude` | `/hooks` lists SessionStart, UserPromptSubmit, PostToolUse, Stop, StopFailure, PreCompact, SessionEnd | Hooks are in `.claude/settings.local.json`. Accept the folder-trust prompt if shown |
| Codex CLI | `codex` | `/hooks`, then **trust the project hooks** | Untrusted hooks are skipped silently. Codex loads project hooks only for trusted projects |
| Gemini CLI | `gemini` | Accept the folder-trust prompt; if there is a `/hooks` command, run it | Project settings may be ignored in an untrusted folder (unconfirmed) |
| Cursor | Open the folder in Cursor, use Agent chat | Cursor Settings → Hooks (or the hooks output channel) | Cursor documentation now lives at docs.grok.com and calls the product Grok Build. The IDE and Agents Window read `.cursor/hooks.json`; the terminal UI reads `.grok/hooks/*.json`, which whereiwas does not write |
| omp | `omp` | Restart omp first so it loads `.omp/hooks/pre/whereiwas.ts` | No context injection: in step 5 ask `What do the .whereiwas files say about this project?` and expect it to read them |

Install a tool you don't have yet with its own installer (for example `npm install -g @openai/codex` or `npm install -g @google/gemini-cli`), then sign in.

## What to send back

For each tool, one message with:

1. The tool name and version (for example `claude --version`).
2. The full output of `node .whereiwas/bin/whereiwas.mjs doctor --report` after steps 2 to 4, and again after step 6.
3. Yes or no: did step 5 list the headings? If no, paste the model's answer.
4. Did step 6 report a cut-off session, and did a `RECOVERED` section appear?
5. Anything unexpected: a trust prompt, a hook error shown by the tool, a slow start.

If a tool shows `No events received`, also send what its own hook screen says (step 1) and whether you started it from the project root.

## Testing the plugin build instead

Skip `init`. Install the plugin as described in [plugins.md](plugins.md) in a scratch project, set `WHEREIWAS_DEBUG=1` before starting the tool, and run the same steps. The data folder is created on the first event, and `node <plugin>/runtime/bin/whereiwas.mjs doctor --report` prints the same report; the exact script path is on the `CLI:` line of the session-start context. `doctor` should say `install mode: plugin`.
