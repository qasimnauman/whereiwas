// Generates the hook files shipped inside the plugin and extension builds, from the same event table the
// project installer uses, so the two cannot drift apart. Pure local file operations.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pluginHookDoc } from "./install.mjs";

const PKG = join(dirname(fileURLToPath(import.meta.url)), "..");
const dump = doc => `${JSON.stringify(doc, null, "\t")}\n`;

const CODEX_NOTE = "whereiwas lifecycle hooks. Codex skips plugin hooks until you review and trust them in /hooks.";

/** Repo-relative path -> expected content, for the hook files committed at the plugin root. */
export function pluginFiles() {
	return new Map([
		["hooks/hooks.json", dump(pluginHookDoc("claude"))],
		["hooks/codex.json", dump({ description: CODEX_NOTE, ...pluginHookDoc("codex") })],
	]);
}

/** Write the committed plugin hook files. Returns the paths written. */
export function writePluginFiles(root = PKG) {
	const out = [];
	for (const [rel, text] of pluginFiles()) {
		mkdirSync(dirname(join(root, rel)), { recursive: true });
		writeFileSync(join(root, rel), text);
		out.push(rel);
	}
	return out;
}

/** Paths whose committed content differs from what the generator would write. Empty means in sync. */
export function pluginDrift(root = PKG) {
	return [...pluginFiles()].filter(([rel, text]) => !existsSync(join(root, rel)) || readFileSync(join(root, rel), "utf8") !== text).map(([rel]) => rel);
}

/**
 * Build a standalone Gemini CLI extension directory. Gemini requires `hooks/hooks.json` at the extension root, which
 * would collide with the Claude Code hook file of the same name, so it is built into its own directory (publish it
 * as a separate branch and install with `gemini extensions install <repo> --ref <branch>`).
 */
export function buildGeminiExtension(dir) {
	const out = resolve(dir);
	const pkg = JSON.parse(readFileSync(join(PKG, "package.json"), "utf8"));
	rmSync(out, { recursive: true, force: true });
	mkdirSync(join(out, "hooks"), { recursive: true });
	cpSync(join(PKG, "runtime"), join(out, "runtime"), { recursive: true });
	cpSync(join(PKG, "skills"), join(out, "skills"), { recursive: true });
	mkdirSync(join(out, "templates"), { recursive: true });
	for (const name of ["STATE.md", "TASKS.md"]) cpSync(join(PKG, "templates", name), join(out, "templates", name));
	cpSync(join(PKG, "LICENSE"), join(out, "LICENSE"));
	writeFileSync(join(out, "hooks", "hooks.json"), dump(pluginHookDoc("gemini")));
	writeFileSync(join(out, "gemini-extension.json"), dump({ name: pkg.name, version: pkg.version, description: pkg.description }));
	return out;
}
