---
description: Requirements for writing or editing a SKILL.md file
globs: ["**/SKILL.md"]
---

- Frontmatter MUST contain `name` (identical to the directory name) and `description`.
- `description` states what the skill does AND when to use it; the model selects skills from it alone.
- Keep the body procedural and under ~500 lines; move bulk reference material into sibling files and link them relatively.
- Do not nest skills; discovery reads only `<skills-root>/<name>/SKILL.md`.
- After editing a skill under `.omp/skills/`, mirror it byte-for-byte into `.claude/skills/`.
