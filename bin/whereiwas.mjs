#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { ALL_TOOLS, init, uninstall } from "../src/install.mjs";

const HELP = `whereiwas: local-only session handoff between AI coding agents and accounts.

Usage:
  whereiwas init       [--tools claude,codex,gemini,cursor,omp] [--share | --team] [--dir <path>]
  whereiwas uninstall  [--purge] [--dir <path>]

Options:
  --tools <list>  Tools to wire up (default: all of ${ALL_TOOLS.join(", ")})
  --share         Hook configs, runtime, STATE.md and TASKS.md are committed, so people can hand work to each
                  other one after another. Not for concurrent work: two people editing STATE.md conflict.
                  Default is private: everything is git-ignored and stays on this machine.
  --team          Like --share, but every developer writes only .whereiwas/team/<name>/, so people can work
                  at the same time without conflicts and see what teammates are doing. The name comes from
                  WHEREIWAS_USER, else git config user.name.
  --purge         With uninstall: also delete .whereiwas/ (STATE.md, TASKS.md, logs)
  --dir <path>    Project directory (default: current directory)
  -v, --version   Print version
  -h, --help      Print this help

After install, run inside the project:
  node .whereiwas/bin/whereiwas.mjs status | note "<text>" | purge [--all]
`;

function parse(argv) {
	const opts = { _: [] };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--share") opts.share = true;
		else if (a === "--team") opts.team = true;
		else if (a === "--purge") opts.purge = true;
		else if (a === "-h" || a === "--help") opts.help = true;
		else if (a === "-v" || a === "--version") opts.version = true;
		else if (a === "--tools" || a === "--dir") {
			const v = argv[++i];
			if (!v) throw new Error(`${a} needs a value`);
			opts[a.slice(2)] = v;
		} else if (a.startsWith("-")) throw new Error(`unknown option: ${a}`);
		else opts._.push(a);
	}
	return opts;
}

try {
	const opts = parse(process.argv.slice(2));
	const [cmd] = opts._;
	if (opts.version) {
		process.stdout.write(`${JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version}\n`);
	} else if (opts.help || !cmd) {
		process.stdout.write(HELP);
	} else if (cmd === "init") {
		const r = init({ dir: opts.dir, share: !!opts.share, team: !!opts.team, tools: opts.tools ? opts.tools.split(",").map(s => s.trim()).filter(Boolean) : ALL_TOOLS });
		const mode = r.team ? `team mode, you are "${r.me}"` : r.share ? "shared" : "private";
		process.stdout.write(`Installed in ${r.root} (${mode}) for: ${r.tools.join(", ")}\n${r.written.map(f => `  ${f}`).join("\n")}\n`);
		if (r.migrated) process.stdout.write(`\nYour existing STATE.md and TASKS.md moved to .whereiwas/team/${r.me}/.\n`);
		if (r.team) process.stdout.write("\nCommit .whereiwas/ and the files above. Each teammate runs the same install once, or just pulls: their own folder is created on first use. Recorded data (LOG.jsonl, AUTO.md, config.json) stays git-ignored.\n");
		else process.stdout.write(r.share ? "\nCommit the files above. Recorded data (.whereiwas/LOG.jsonl, AUTO.md) stays git-ignored.\n" : "\nEverything is git-ignored and stays on this machine. Use --share to hand work to teammates one after another, or --team for concurrent work.\n");
		process.stdout.write("Codex: open /hooks once and trust the project hooks.\n");
	} else if (cmd === "uninstall") {
		const r = uninstall({ dir: opts.dir, purge: !!opts.purge });
		process.stdout.write(`Removed from ${r.root}:\n${r.removed.map(f => `  ${f}`).join("\n") || "  (nothing found)"}\n`);
		if (r.keptData) process.stdout.write("Kept .whereiwas/ data (STATE.md, TASKS.md, logs). Re-run with --purge to delete it.\n");
	} else {
		throw new Error(`unknown command: ${cmd}`);
	}
} catch (err) {
	process.stderr.write(`whereiwas: ${err.message}\n`);
	process.exitCode = 1;
}
