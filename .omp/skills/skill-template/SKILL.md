---
name: skill-template
description: Scaffold a new agent skill in this repository. Use when asked to create, add, or bootstrap a skill, or when a SKILL.md needs the standard structure.
---

# Create a new skill

1. Pick a lowercase-hyphenated name, e.g. `pdf-extract`.
2. Create `.omp/skills/<name>/SKILL.md` with this frontmatter:

   ```markdown
   ---
   name: <name>
   description: <what it does>. Use when <trigger conditions>.
   ---
   ```

3. Write the body as numbered, imperative steps. State inputs, outputs, and failure handling.
4. Put supporting files (scripts, templates, references) next to `SKILL.md` and link them by relative path.
5. Copy the finished directory byte-for-byte to `.claude/skills/<name>/`.
6. Verify: the directory name equals `name`, and `description` names concrete triggers.
