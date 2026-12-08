---
description: Audit one skill directory (or all skills when no path is given)
argument-hint: "[skill-name]"
---

Audit `.claude/skills/$ARGUMENTS` (all of `.claude/skills/` if no argument was given) yourself, in this session. Do not spawn subagents.

Report only concrete defects, each with `path:line`:

- missing or mismatched `name` / `description` frontmatter
- descriptions that do not state when to use the skill
- broken relative links to sibling files
- `.omp/skills/<name>` and `.claude/skills/<name>` copies that differ

Say "no findings" when clean. Do not edit files.
