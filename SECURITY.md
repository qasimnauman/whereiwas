# Security policy

## Supported versions

Only the latest release receives fixes while the project is in alpha (0.x).

## Reporting a vulnerability

Please report privately, not in a public issue: use this repository's **Security → Report a vulnerability** (GitHub private vulnerability reporting).

Include what you found, how to reproduce it, and the version. You should get an acknowledgement within a few days.

## What counts as a vulnerability

- Anything that makes agent-handoff send data off the machine, which contradicts [PRIVACY.md](PRIVACY.md)
- Writing outside the project directory, or following paths from untrusted hook payloads
- Recording credentials that the redaction should catch, in a way that is easy to trigger
- Code execution from untrusted input (hook payloads, config files, `AGENTS.md` blocks)
- Install-time code execution
