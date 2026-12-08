#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { ALL_TOOLS, init, uninstall } from "../src/install.mjs";

const HELP = `agent-handoff: local-only session handoff between AI coding agents and accounts.

Usage:
  agent-handoff init       [--tools claude,codex,gemini,cursor,omp] [--share] [--dir <path>]
  agent-handoff uninstall  [--purge] [--dir <path>]

Options:
  --tools <list>  Tools to wire up (default: all of ${ALL_TOOLS.join(", ")})
  --share         Team mode: hook configs, runtime, STATE.md and TASKS.md are meant to be committed.
                  Default is private: everything is git-ignored and stays on this machine.
  --purge         With uninstall: also delete .handoff/ (STATE.md, TASKS.md, logs)
  --dir <path>    Project directory (default: current directory)
  -v, --version   Print version
  -h, --help      Print this help

After install, run inside the project:
  node .handoff/bin/handoff.mjs status | note "<text>" | purge [--all]
`;

function parse(argv) {
	const opts = { _: [] };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === "--share") opts.share = true;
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
		const r = init({ dir: opts.dir, share: !!opts.share, tools: opts.tools ? opts.tools.split(",").map(s => s.trim()).filter(Boolean) : ALL_TOOLS });
		process.stdout.write(`Installed in ${r.root} (${r.share ? "shared" : "private"} mode) for: ${r.tools.join(", ")}\n${r.written.map(f => `  ${f}`).join("\n")}\n`);
		process.stdout.write(r.share ? "\nCommit the files above. Recorded data (.handoff/LOG.jsonl, AUTO.md) stays git-ignored.\n" : "\nEverything is git-ignored and stays on this machine. Use --share for team mode.\n");
		process.stdout.write("Codex: open /hooks once and trust the project hooks.\n");
	} else if (cmd === "uninstall") {
		const r = uninstall({ dir: opts.dir, purge: !!opts.purge });
		process.stdout.write(`Removed from ${r.root}:\n${r.removed.map(f => `  ${f}`).join("\n") || "  (nothing found)"}\n`);
		if (r.keptData) process.stdout.write("Kept .handoff/ data (STATE.md, TASKS.md, logs). Re-run with --purge to delete it.\n");
	} else {
		throw new Error(`unknown command: ${cmd}`);
	}
} catch (err) {
	process.stderr.write(`agent-handoff: ${err.message}\n`);
	process.exitCode = 1;
}
