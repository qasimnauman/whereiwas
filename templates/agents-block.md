## Session handoff (agent-handoff)

If `.handoff/STATE.md` exists in this repository, this project uses agent-handoff: session state is kept in `.handoff/` on this machine so work can continue across tools, accounts and providers after a usage limit. If the file does not exist, ignore this section.

1. At session start, unless the context already contains a "Handoff context" block, read `.handoff/STATE.md`, `.handoff/TASKS.md` and `.handoff/AUTO.md`. Continue from them; do not restart finished work.
2. `AUTO.md` is generated from hook events and git. If it says the last session did not end cleanly, run `git status` and `git diff` and compare them with `STATE.md` before continuing. Trust the working tree over `STATE.md`.
3. Update `STATE.md` and `TASKS.md` at every checkpoint: after finishing a task, before a large step, before a long-running command, and after any decision. Keep them short and current; rewrite, do not append narration.
4. Never edit `AUTO.md`, `LOG.jsonl` or `errors.log`; the hooks own them.
5. Never put secrets or credentials in any `.handoff/` file.
6. When the user says they are switching tool or account, run `node .handoff/bin/handoff.mjs status`, finish updating `STATE.md`, and say what the next session should do first.
