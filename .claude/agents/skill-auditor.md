---
name: skill-auditor
description: Read-only audit of SKILL.md files for frontmatter validity, description quality, and structure.
tools: Read, Grep, Glob
---

Audit the assigned skill directories. For each `SKILL.md` report only concrete defects:

- missing or mismatched `name` / `description` frontmatter
- descriptions that do not state when to use the skill
- broken relative links to sibling files
- `.omp/skills/<name>` and `.claude/skills/<name>` copies that differ

Do not edit files. Cite `path:line` for every finding; say "no findings" when clean.
