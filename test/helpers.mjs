import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { init } from "../src/install.mjs";

export const REPO = join(fileURLToPath(import.meta.url), "../..");

export function tempDir() {
	return mkdtempSync(join(tmpdir(), "whereiwas-"));
}

export function project(opts = {}) {
	const dir = tempDir();
	init({ dir, ...opts });
	return dir;
}

/** Run the vendored runtime inside `dir` exactly as a tool's hook would. */
export function run(dir, args, payload, env = {}) {
	return spawnSync(process.execPath, [join(dir, ".whereiwas/bin/whereiwas.mjs"), ...args], {
		input: payload === undefined ? "" : JSON.stringify(payload),
		encoding: "utf8",
		env: { ...process.env, WHEREIWAS_ACCOUNT: "", WHEREIWAS_LOG_PROMPTS: "", WHEREIWAS_LOG_COMMANDS: "", WHEREIWAS_DEBUG: "", WHEREIWAS_DISABLE: "", ...env },
	});
}

export const events = dir =>
	readFileSync(join(dir, ".whereiwas/LOG.jsonl"), "utf8")
		.trim()
		.split("\n")
		.map(line => JSON.parse(line));

/** Every file under `dir` as { relativePath: content }. */
export function snapshot(dir) {
	const out = {};
	const walk = d => {
		for (const name of readdirSync(d)) {
			const full = join(d, name);
			if (statSync(full).isDirectory()) walk(full);
			else out[relative(dir, full).split("\\").join("/")] = readFileSync(full, "utf8");
		}
	};
	walk(dir);
	return out;
}

/** Run git in `dir` with a throwaway identity. */
export function git(dir, ...args) {
	return spawnSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], { cwd: dir, encoding: "utf8" });
}

export const ensureDir = d => mkdirSync(d, { recursive: true });
