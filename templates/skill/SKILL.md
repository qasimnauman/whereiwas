---
name: handoff
description: Checkpoint or resume cross-tool session state in .handoff/. Use when starting a session, finishing a task, before a large step, when the user says they are switching tool, account or provider, or after a usage limit cut a session off.
---

# Handoff checkpoint

State lives in `.handoff/`. `STATE.md` and `TASKS.md` are yours to write; `AUTO.md` and `LOG.jsonl` belong to the hooks.

## Resume

1. Run `node .handoff/bin/handoff.mjs status`. It refreshes `AUTO.md` and prints everything.
2. If it reports the last session did not end cleanly, run `git status` and `git diff` and reconcile them with `STATE.md`. The working tree wins.
3. Continue from `TASKS.md` "In progress". Do not redo "Done".

## Checkpoint

1. Rewrite `.handoff/STATE.md` in place. Keep these sections, under ~60 lines, no secrets:
   - Goal, Current task, Done, Next steps (ordered, first one actionable), Decisions (with the reason), Open questions, Last updated (tool + what you just did).
2. Update `.handoff/TASKS.md`: one line per task, moved between In progress / To do / Done.
3. Record anything the hooks cannot see, such as why you are stopping: `node .handoff/bin/handoff.mjs note "hit weekly limit, mid-refactor of X"`.

## Switching tool or account

Checkpoint, then tell the user the first thing the next session should do. The next tool loads the same files.
