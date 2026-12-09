// `whereiwas.mjs doctor`: checks the install and, unlike a README, reports which tools have actually
// delivered events here. All checks are local and read-only.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { CLI, git, HOME, loadConfig, ME, PATHS, readEvents, redact, ROOT, TEAM, VENDORED } from "./store.mjs";
import { safeRead, teammates } from "./team.mjs";

const TOOL_FILES = {
	claude: [".claude/settings.local.json", ".claude/settings.json"],
	codex: [".codex/hooks.json"],
	gemini: [".gemini/settings.json"],
	cursor: [".cursor/hooks.json"],
	omp: [".omp/hooks/pre/whereiwas.ts"],
};
const HINTS = {
	codex: "open /hooks inside Codex and trust the project hooks, and start Codex from the project root",
	gemini: "start Gemini CLI from the project root",
	cursor: "open this folder as the Cursor project",
	omp: "restart omp so it loads the hook",
	claude: "start Claude Code in this project",
};

/** Returns { text, ok }. `ok` is false only when something is actually broken or leaking. */
export function doctor() {
	const lines = [];
	let ok = true;
	const add = (mark, msg) => lines.push(`${mark.padEnd(6)} ${msg}`);
	const fail = msg => {
		ok = false;
		add("[fail]", msg);
	};

	const major = Number(process.versions.node.split(".")[0]);
	if (major >= 20) add("[ok]", `Node.js ${process.versions.node}`);
	else fail(`Node.js ${process.versions.node} is too old; 20 or newer is required`);
	add("[ok]", VENDORED ? "install mode: project install (runtime vendored in .whereiwas/)" : `install mode: plugin (runtime at ${CLI}); data in ${ROOT}`);
	const mates = TEAM ? teammates(HOME, ME) : [];
	if (TEAM) add("[ok]", `team mode: you are "${ME}"; ${mates.length} teammate(s)${mates.length ? `: ${mates.join(", ")}` : ""}`);

	for (const [name, path] of [["STATE.md", PATHS.state], ["TASKS.md", PATHS.tasks]]) {
		if (existsSync(path)) add("[ok]", `${name} present`);
		else add("[warn]", `${name} is missing`);
	}

	lines.push("", "Tools (configured = hook config found; seen = events actually received from a real session):");
	const events = readEvents(5000);
	for (const [tool, files] of Object.entries(TOOL_FILES)) {
		const configured = (!VENDORED && tool !== "cursor") || files.some(f => existsSync(join(ROOT, f)) && readFileSync(join(ROOT, f), "utf8").includes("whereiwas"));
		const mine = events.filter(e => e.tool === tool);
		if (!configured) add("[--]", `${tool}: not configured here`);
		else if (!mine.length) add("[warn]", `${tool}: configured, never seen. ${HINTS[tool]}`);
		else add("[ok]", `${tool}: seen ${mine.length} event(s), last ${mine.at(-1).ts}`);
	}

	lines.push("", "Privacy:");
	if (git(["rev-parse", "--is-inside-work-tree"]) !== "true") {
		add("[--]", "not a git repository; tracking and ignore checks skipped");
	} else {
		const recorded = [".whereiwas/LOG.jsonl", ".whereiwas/AUTO.md", ".whereiwas/RECOVERED.md", ".whereiwas/errors.log", ".whereiwas/config.json"];
		const tracked = git(["ls-files", ...recorded]).split("\n").filter(Boolean);
		if (tracked.length) fail(`recorded data is tracked by git: ${tracked.join(", ")}. Run: git rm --cached <file>`);
		else add("[ok]", "no recorded data is tracked by git");
		if (git(["check-ignore", ".whereiwas/LOG.jsonl"])) add("[ok]", "LOG.jsonl is git-ignored");
		else add("[warn]", "LOG.jsonl is not git-ignored; re-run `whereiwas init` or add .whereiwas/LOG.jsonl to .gitignore");
		if (TEAM) {
			if (git(["ls-files", `.whereiwas/team/${ME}/STATE.md`])) add("[ok]", "your STATE.md is committed, so teammates can see it");
			else add("[warn]", `your notes (.whereiwas/team/${ME}/) are not committed yet; teammates cannot see them until you commit and push`);
		} else if (git(["ls-files", ".whereiwas/STATE.md", ".whereiwas/TASKS.md"])) {
			add("[warn]", "STATE.md/TASKS.md are tracked by git (shared mode). Review them before pushing");
		}
	}
	const watched = [["STATE.md", PATHS.state], ["TASKS.md", PATHS.tasks], ["AUTO.md", PATHS.auto], ["RECOVERED.md", PATHS.recovered]];
	for (const mate of mates) for (const f of ["STATE.md", "TASKS.md"]) watched.push([`team/${mate}/${f}`, join(HOME, "team", mate, f)]);
	for (const [name, path] of watched) {
		const text = safeRead(path);
		if (text && redact(text) !== text) add("[warn]", `${name} contains something that looks like a secret; it is masked in injected context, but remove it${name.startsWith("team/") ? " (ask the author)" : ""}`);
	}
	const cfg = loadConfig();
	add("[ok]", `recording: prompts ${cfg.logPrompts ? "on" : "off"}, commands ${cfg.logCommands ? "on" : "off"}, assistant text ${cfg.logAssistant ? "on" : "off"}`);

	if (existsSync(PATHS.errors)) {
		const last = readFileSync(PATHS.errors, "utf8").trim().split("\n").at(-1);
		add("[warn]", `errors.log exists; last entry: ${last.slice(0, 160)}`);
	}
	return { text: lines.join("\n"), ok };
}

const KINDS = ["start", "prompt", "tool", "stop"];
const union = (set, csv) => csv?.split(",").forEach(k => set.add(k));
const scrub = s => s.split(ROOT).join("<project>").split(homedir()).join("~").slice(0, 200);

/**
 * Markdown report that is safe to share: event names, counts, kinds and payload field NAMES only.
 * It never includes prompts, replies, commands, file paths or transcript paths.
 * Field names are only available for events recorded while debug was on (WHEREIWAS_DEBUG=1 or config.json).
 */
export function report() {
	const events = readEvents(5000).filter(e => e.kind !== "note");
	const cfg = loadConfig();
	const out = [
		"# whereiwas diagnostic report",
		"",
		`- Node.js ${process.versions.node} on ${process.platform} ${process.arch}`,
		`- debug (payload field names): ${cfg.debug ? "on" : "OFF, so field names are missing; set WHEREIWAS_DEBUG=1 or {\"debug\": true} in config.json and repeat the test"}`,
		`- Events recorded: ${events.length}`,
	];
	for (const tool of ["claude", "codex", "gemini", "cursor", "omp"]) {
		const mine = events.filter(e => e.tool === tool);
		out.push("", `## ${tool}`);
		if (!mine.length) {
			out.push("No events received.");
			continue;
		}
		const kinds = new Set(mine.map(e => e.kind));
		const missing = KINDS.filter(k => !kinds.has(k));
		out.push(`- Lifecycle seen: ${KINDS.filter(k => kinds.has(k)).join(", ") || "none"}${missing.length ? `; NOT seen: ${missing.join(", ")}` : ""}`);
		const byEvent = new Map();
		for (const e of mine) {
			const g = byEvent.get(e.event) ?? { n: 0, kind: e.kind, keys: new Set(), input: new Set(), has: new Set(), last: e.ts };
			g.n += 1;
			g.last = e.ts;
			union(g.keys, e.keys);
			union(g.input, e.inputKeys);
			for (const f of ["session", "transcript", "name", "file", "command", "prompt", "assistant", "reason"]) if (e[f]) g.has.add(f);
			byEvent.set(e.event, g);
		}
		for (const [event, g] of byEvent) {
			out.push(`- \`${event}\` x${g.n} (kind: ${g.kind}${g.kind === "other" ? ", UNMAPPED" : ""}); parsed fields: ${[...g.has].join(", ") || "none"}`);
			if (g.keys.size) out.push(`  - payload fields: ${[...g.keys].sort().join(", ")}`);
			if (g.input.size) out.push(`  - tool_input fields: ${[...g.input].sort().join(", ")}`);
		}
		const accounts = [...new Set(mine.map(e => e.account).filter(Boolean))];
		if (accounts.length) out.push(`- Account labels seen: ${accounts.join(", ")}`);
		const failures = mine.filter(e => e.kind === "fail").map(e => (e.reason ?? "").split(":")[0]);
		if (failures.length) out.push(`- Failure types: ${[...new Set(failures)].join(", ")}`);
	}
	out.push("", "## Local errors");
	if (existsSync(PATHS.errors)) {
		const lines = readFileSync(PATHS.errors, "utf8").trim().split("\n").filter(l => !/^\s+at /.test(l));
		out.push(`${lines.length} error line(s). Last: ${scrub(lines.at(-1) ?? "")}`);
	} else {
		out.push("None.");
	}
	return out.join("\n");
}
