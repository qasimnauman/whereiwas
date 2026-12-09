// `whereiwas.mjs doctor`: checks the install and, unlike a README, reports which tools have actually
// delivered events here. All checks are local and read-only.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { git, loadConfig, PATHS, readEvents, redact, ROOT } from "./store.mjs";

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

	for (const [name, path] of [["STATE.md", PATHS.state], ["TASKS.md", PATHS.tasks]]) {
		if (existsSync(path)) add("[ok]", `${name} present`);
		else add("[warn]", `${name} is missing`);
	}

	lines.push("", "Tools (configured = hook config found; seen = events actually received from a real session):");
	const events = readEvents(5000);
	for (const [tool, files] of Object.entries(TOOL_FILES)) {
		const configured = files.some(f => existsSync(join(ROOT, f)) && readFileSync(join(ROOT, f), "utf8").includes("whereiwas"));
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
		if (git(["ls-files", ".whereiwas/STATE.md", ".whereiwas/TASKS.md"])) add("[warn]", "STATE.md/TASKS.md are tracked by git (shared mode). Review them before pushing");
	}
	for (const [name, path] of [["STATE.md", PATHS.state], ["TASKS.md", PATHS.tasks], ["AUTO.md", PATHS.auto], ["RECOVERED.md", PATHS.recovered]]) {
		if (!existsSync(path)) continue;
		const text = readFileSync(path, "utf8");
		if (redact(text) !== text) add("[warn]", `${name} contains something that looks like a secret; it is masked in injected context, but remove it`);
	}
	const cfg = loadConfig();
	add("[ok]", `recording: prompts ${cfg.logPrompts ? "on" : "off"}, commands ${cfg.logCommands ? "on" : "off"}, assistant text ${cfg.logAssistant ? "on" : "off"}`);

	if (existsSync(PATHS.errors)) {
		const last = readFileSync(PATHS.errors, "utf8").trim().split("\n").at(-1);
		add("[warn]", `errors.log exists; last entry: ${last.slice(0, 160)}`);
	}
	return { text: lines.join("\n"), ok };
}
