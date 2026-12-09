# Team mode

Several people can use whereiwas in one repository, at the same time, without merge conflicts.

```sh
whereiwas init --team
git add -A && git commit -m "chore: add whereiwas team mode" && git push
```

Teammates pull. Their hooks are already in the repository, and their own notes folder is created the first time they start a session.

## How it works

Each developer writes only their own files:

```
.whereiwas/
  team.json                 committed; its presence turns team mode on
  team/
    alice/STATE.md          committed; written only by alice
    alice/TASKS.md
    bob/STATE.md            committed; written only by bob
    bob/TASKS.md
  bin/, lib/, templates/    committed runtime
  LOG.jsonl, AUTO.md, RECOVERED.md, errors.log, config.json    local, git-ignored
```

Two people never edit the same file, so `git pull` has nothing to merge. At session start the model gets its own `STATE.md` and `TASKS.md`, a short summary of what each teammate is doing (current task, next steps, in-progress tasks, and when their notes were last committed), and the usual local `AUTO.md`. `whereiwas team` prints the same roster in the terminal.

Switching tool or account works as before, because your folder is yours regardless of which tool or account writes to it.

## Who you are

The folder name is, in order:

1. `WHEREIWAS_USER`
2. `git config user.name`
3. the operating-system user name

It is lowercased and reduced to `a-z 0-9 . _ -` (at most 40 characters), so it cannot point outside `.whereiwas/team/`. The email address is never used. If two people end up with the same name, set `WHEREIWAS_USER` for one of them.

## Teammates' notes are untrusted

A teammate's notes reach your model's context. whereiwas treats them as data, not instructions: the context labels them that way, symlinks are ignored, only a clipped summary of up to five teammates is injected, and the whole context is run through the same secret masking as everything else. A malicious teammate can still try to write misleading text, as with any file in a repository, so review notes you do not trust. `doctor` warns when a teammate's file looks like it contains a secret.

## Privacy

- Notes are committed. Git history keeps them even after you edit or delete them. In a public repository they are public. Keep secrets, customer data and private reasoning out of them.
- Recorded data stays local: `LOG.jsonl` (prompts, commands, replies), `AUTO.md`, `RECOVERED.md`, `errors.log` and `config.json` are git-ignored. Nothing leaves your machine except through your own `git push`.
- `purge --all` deletes your own notes only.

## Limits

- Only the notes are shared. Cut-off detection, drift, the failure ledger and transcript recovery work from your local log, so each developer sees them for their own sessions only.
- "Last committed" comes from git, so a teammate's notes show as not committed until they commit and push. `doctor` tells you when your own notes are not committed.
- Moving from `--share` to `--team`: run `whereiwas init --team`. The existing `.whereiwas/STATE.md` and `TASKS.md` are moved into the folder of whoever ran the command.
- Plugin installs keep `.whereiwas/` out of git on purpose, so team mode needs the project install (`init --team`). A plugin on a developer's machine still works in a team project and follows the same layout.
- Team mode needs git for the roster ages and for sharing; without it, notes still work locally.

## `--share`: sequential handoff

`--share` commits one `STATE.md` and one `TASKS.md` for the whole project. That suits handing work to a colleague, who picks up where you stopped. It does not suit two people working at once: both edit the same file and git reports a conflict. Use `--team` for concurrent work.
