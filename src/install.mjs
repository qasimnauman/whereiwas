// Installer: copies the runtime into <project>/.whereiwas and wires each tool's hooks.
// Pure local file operations. Every change is computed in memory first, so a config we cannot
// parse aborts the whole run before anything is written.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { developerName } from "../runtime/lib/team.mjs";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const RUNTIME = join(PKG, "runtime");
const TEMPLATES = join(PKG, "templates");
const tpl = name => readFileSync(join(TEMPLATES, name), "utf8");
/** Seed text for STATE.md and TASKS.md; the same files the runtime uses when it seeds a project itself. */
const seed = name => readFileSync(join(RUNTIME, "templates", name), "utf8");
/** The skill is shipped once, in the plugin's `skills/` directory, and reused by the project installer. */
const skillText = () => readFileSync(join(PKG, "skills", "whereiwas", "SKILL.md"), "utf8");

export const ALL_TOOLS = ["claude", "codex", "gemini", "cursor", "omp"];

const MARKER = ".whereiwas/bin/whereiwas.mjs";
const AGENTS_START = "<!-- whereiwas:start -->";
const AGENTS_END = "<!-- whereiwas:end -->";
const IGNORE_START = "# whereiwas:start (managed; `whereiwas uninstall` removes it)";
const IGNORE_END = "# whereiwas:end";
const OMP_HOOK = ".omp/hooks/pre/whereiwas.ts";
const SKILLS = { claude: ".claude/skills/whereiwas/SKILL.md", omp: ".omp/skills/whereiwas/SKILL.md" };

// [event, matcher, timeoutSeconds]
const EVENTS = {
	claude: [
		["SessionStart"],
		["UserPromptSubmit"],
		["PostToolUse", "Write|Edit|MultiEdit|NotebookEdit|Bash"],
		["Stop"],
		["StopFailure"],
		["PreCompact"],
		["SessionEnd"],
	],
	codex: [["SessionStart"], ["UserPromptSubmit"], ["PostToolUse"], ["Stop"], ["PreCompact"], ["SessionEnd", null, 3]],
	gemini: [
		["SessionStart"],
		["BeforeAgent"],
		["AfterTool", "write_file|replace|run_shell_command"],
		["AfterAgent"],
		["PreCompress"],
		["SessionEnd", null, 5],
	],
	cursor: [["sessionStart"], ["beforeSubmitPrompt"], ["afterFileEdit"], ["afterShellExecution"], ["preCompact"], ["stop"], ["sessionEnd"]],
};

const configFile = (tool, share) =>
	({
		claude: share ? ".claude/settings.json" : ".claude/settings.local.json",
		codex: ".codex/hooks.json",
		gemini: ".gemini/settings.json",
		cursor: ".cursor/hooks.json",
	})[tool];

const PLUGIN_RUNTIME = "runtime/bin/whereiwas.mjs";

/** `style` "project": hooks call the runtime vendored into the project. "plugin": hooks call the runtime inside the plugin or extension. */
function handler(tool, event, seconds, style) {
	const plugin = style === "plugin";
	const command = `node ${MARKER} hook ${tool} ${event}`;
	switch (tool) {
		case "claude":
			return { type: "command", command: "node", args: [plugin ? `\${CLAUDE_PLUGIN_ROOT}/${PLUGIN_RUNTIME}` : `\${CLAUDE_PROJECT_DIR}/${MARKER}`, "hook", "claude", event], timeout: seconds };
		case "codex":
			// Codex truncates SessionStart context above 2500 tokens by default; the handoff context can be larger.
			return {
				type: "command",
				command: plugin ? `node "\${PLUGIN_ROOT}/${PLUGIN_RUNTIME}" hook codex ${event}` : command,
				timeout: seconds,
				...(event === "SessionStart" ? { additionalContextLimit: 4000 } : {}),
			};
		case "gemini":
			return { type: "command", name: "whereiwas", command: plugin ? `node "\${extensionPath}/${PLUGIN_RUNTIME}" hook gemini ${event}` : command, timeout: seconds * 1000 };
		default:
			return { command, timeout: seconds };
	}
}

const isOurs = h => JSON.stringify(h).includes(MARKER);

/** Add (or, with add=false, remove) our hook entries, keeping everything the user already has. */
function applyHooks(doc, tool, add, style = "project") {
	doc.hooks ??= {};
	if (tool === "cursor") doc.version ??= 1;
	for (const [event, matcher, secs = 10] of EVENTS[tool]) {
		const kept = (doc.hooks[event] ?? []).filter(entry => !(tool === "cursor" ? isOurs(entry) : entry.hooks?.some(isOurs)));
		if (add) {
			if (tool === "cursor") kept.push(handler(tool, event, secs, style));
			else kept.push({ ...(matcher ? { matcher } : {}), hooks: [handler(tool, event, secs, style)] });
		}
		if (kept.length) doc.hooks[event] = kept;
		else delete doc.hooks[event];
	}
	if (!Object.keys(doc.hooks).length) delete doc.hooks;
}

/** Hook file shipped inside a plugin or extension: `{ "hooks": { ... } }`. Cursor has no plugin build, so it is not offered. */
export function pluginHookDoc(tool) {
	if (!["claude", "codex", "gemini"].includes(tool)) throw new Error(`no plugin hook file for ${tool}`);
	const doc = {};
	applyHooks(doc, tool, true, "plugin");
	return doc;
}

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function upsertBlock(text, start, end, body) {
	const block = `${start}\n${body.trim()}\n${end}`;
	const re = new RegExp(`${esc(start)}[\\s\\S]*?${esc(end)}`);
	if (text && re.test(text)) return text.replace(re, () => block);
	return text ? `${text.trimEnd()}\n\n${block}\n` : `${block}\n`;
}

function removeBlock(text, start, end) {
	return text.replace(new RegExp(`\\n*${esc(start)}[\\s\\S]*?${esc(end)}\\n*`), "\n").replace(/^\n+/, "");
}

function project(root) {
	const abs = rel => join(root, rel);
	return {
		abs,
		exists: rel => existsSync(abs(rel)),
		read: rel => (existsSync(abs(rel)) ? readFileSync(abs(rel), "utf8") : null),
		json(rel) {
			const raw = this.read(rel);
			if (raw === null || !raw.trim()) return {};
			try {
				return JSON.parse(raw);
			} catch {
				throw new Error(`${rel} is not plain JSON (comments or trailing commas?). Add the whereiwas hooks by hand; nothing was changed.`);
			}
		},
		write(rel, text) {
			mkdirSync(dirname(abs(rel)), { recursive: true });
			writeFileSync(abs(rel), text);
		},
	};
}

const dump = doc => `${JSON.stringify(doc, null, "\t")}\n`;

/**
 * Install whereiwas into `dir`.
 * share=false (default): everything stays private to this machine (git-ignored).
 * share=true: hook configs, runtime, STATE.md and TASKS.md are meant to be committed; only recorded data is ignored.
 *   This is a handoff between people one after another; two people editing the same STATE.md will conflict.
 * team=true: like share, but each developer writes only .whereiwas/team/<name>/, so concurrent work never conflicts.
 *   Once .whereiwas/team.json exists, a re-run keeps team mode.
 */
export function init({ dir = process.cwd(), tools = ALL_TOOLS, share = false, team = false } = {}) {
	const root = resolve(dir);
	const unknown = tools.filter(t => !ALL_TOOLS.includes(t));
	if (unknown.length) throw new Error(`unknown tool(s): ${unknown.join(", ")}. Supported: ${ALL_TOOLS.join(", ")}`);
	if (!existsSync(root)) throw new Error(`directory not found: ${root}`);
	const p = project(root);
	const teamMode = team || p.exists(".whereiwas/team.json");
	share = share || teamMode;
	const plan = new Map();

	for (const tool of tools) {
		if (EVENTS[tool]) {
			const file = configFile(tool, share);
			const doc = p.json(file);
			applyHooks(doc, tool, true);
			plan.set(file, dump(doc));
		}
		if (SKILLS[tool]) plan.set(SKILLS[tool], skillText());
	}
	if (tools.includes("omp")) plan.set(OMP_HOOK, readFileSync(join(PKG, "hooks", "omp.ts"), "utf8"));

	plan.set("AGENTS.md", upsertBlock(p.read("AGENTS.md") ?? "", AGENTS_START, AGENTS_END, tpl(teamMode ? "agents-block-team.md" : "agents-block.md")));

	if (tools.includes("claude")) {
		const rootClaude = p.read("CLAUDE.md");
		const dotClaude = p.read(".claude/CLAUDE.md");
		if (![rootClaude, dotClaude].some(t => t && t.includes("AGENTS.md"))) {
			if (dotClaude !== null && rootClaude === null) plan.set(".claude/CLAUDE.md", `${dotClaude.trimEnd()}\n\n@../AGENTS.md\n`);
			else plan.set("CLAUDE.md", `${rootClaude ? `${rootClaude.trimEnd()}\n\n` : ""}@AGENTS.md\n`);
		}
	}
	if (tools.includes("gemini")) {
		const gemini = p.read("GEMINI.md");
		if (!gemini?.includes("AGENTS.md")) plan.set("GEMINI.md", `${gemini ? `${gemini.trimEnd()}\n\n` : ""}@./AGENTS.md\n`);
	}

	// Files we create (rather than edit) are git-ignored in private mode so they never reach a teammate.
	// Entries from an earlier run are kept: on a re-run those files already exist and would look pre-existing.
	const gitignore = p.read(".gitignore") ?? "";
	const previous = gitignore.includes(IGNORE_START)
		? gitignore.slice(gitignore.indexOf(IGNORE_START) + IGNORE_START.length, gitignore.indexOf(IGNORE_END)).split("\n").map(l => l.trim()).filter(Boolean)
		: [];
	const created = [...plan.keys()].filter(rel => !p.exists(rel) && rel !== ".gitignore");
	const ignoreBody = share
		? [".whereiwas/LOG.jsonl", ".whereiwas/AUTO.md", ".whereiwas/RECOVERED.md", ".whereiwas/errors.log", ".whereiwas/config.json"]
		: [...new Set([".whereiwas/", ...previous, ...created])];
	plan.set(".gitignore", upsertBlock(gitignore, IGNORE_START, IGNORE_END, ignoreBody.join("\n")));

	// Everything parsed and planned: now touch the disk.
	mkdirSync(p.abs(".whereiwas"), { recursive: true, mode: 0o700 });
	cpSync(RUNTIME, p.abs(".whereiwas"), { recursive: true });
	let me = null;
	let migrated = false;
	if (teamMode) {
		me = developerName({ cwd: root });
		if (!p.exists(".whereiwas/team.json")) p.write(".whereiwas/team.json", `${JSON.stringify({ version: 1 }, null, "\t")}\n`);
		for (const name of ["STATE.md", "TASKS.md"]) {
			const own = `.whereiwas/team/${me}/${name}`;
			if (p.exists(own)) continue;
			const old = `.whereiwas/${name}`;
			// A project that used the shared files before: they become this developer's own notes.
			if (p.exists(old)) (p.write(own, p.read(old)), rmSync(p.abs(old)), (migrated = true));
			else p.write(own, seed(name));
		}
	} else {
		for (const name of ["STATE.md", "TASKS.md"]) if (!p.exists(`.whereiwas/${name}`)) p.write(`.whereiwas/${name}`, seed(name));
	}
	for (const [rel, text] of plan) p.write(rel, text);

	return { root, share, team: teamMode, me, migrated, tools, written: [".whereiwas/", ...plan.keys()], ignored: ignoreBody };
}

/** Remove everything `init` added. Recorded data (STATE.md, TASKS.md, log) is kept unless `purge` is set. */
export function uninstall({ dir = process.cwd(), purge = false } = {}) {
	const root = resolve(dir);
	const p = project(root);
	const removed = [];

	for (const tool of Object.keys(EVENTS)) {
		for (const file of tool === "claude" ? [configFile(tool, true), configFile(tool, false)] : [configFile(tool, true)]) {
			if (!p.exists(file)) continue;
			const doc = p.json(file);
			applyHooks(doc, tool, false);
			const empty = Object.keys(doc).every(k => k === "version" || k === "$schema" || k === "description");
			if (empty) rmSync(p.abs(file));
			else p.write(file, dump(doc));
			removed.push(file);
		}
	}
	if (p.read(OMP_HOOK)?.includes("whereiwas")) (rmSync(p.abs(OMP_HOOK)), removed.push(OMP_HOOK));
	for (const rel of Object.values(SKILLS)) {
		if (p.read(rel)?.includes("name: whereiwas")) (rmSync(dirname(p.abs(rel)), { recursive: true }), removed.push(dirname(rel)));
	}
	for (const [rel, start, end] of [["AGENTS.md", AGENTS_START, AGENTS_END], [".gitignore", IGNORE_START, IGNORE_END]]) {
		const text = p.read(rel);
		if (text?.includes(start)) {
			const next = removeBlock(text, start, end);
			if (next.trim()) p.write(rel, `${next.trimEnd()}\n`);
			else rmSync(p.abs(rel));
			removed.push(rel);
		}
	}
	if (p.exists(".whereiwas")) {
		if (purge) rmSync(p.abs(".whereiwas"), { recursive: true, force: true });
		else for (const sub of ["bin", "lib", "templates"]) rmSync(p.abs(`.whereiwas/${sub}`), { recursive: true, force: true });
		removed.push(purge ? ".whereiwas/" : ".whereiwas/bin, .whereiwas/lib, .whereiwas/templates");
	}
	return { root, removed, keptData: !purge && p.exists(".whereiwas") };
}
