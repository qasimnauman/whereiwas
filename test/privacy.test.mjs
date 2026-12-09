// Guards the project's central promise: no data leaves the user's machine.
// These checks read our own source; a change that adds network access, telemetry, a dependency or
// an install script must fail here and be justified in review.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { REPO } from "./helpers.mjs";

const SOURCE_DIRS = ["bin", "src", "runtime", "templates", "hooks"];

function sourceFiles() {
	const out = [];
	const walk = d => {
		for (const name of readdirSync(d)) {
			const full = join(d, name);
			if (statSync(full).isDirectory()) walk(full);
			else if (/\.(mjs|js|ts)$/.test(name)) out.push([relative(REPO, full).split("\\").join("/"), readFileSync(full, "utf8")]);
		}
	};
	for (const d of SOURCE_DIRS) walk(join(REPO, d));
	return out;
}

const files = sourceFiles();

test("source files were found", () => {
	assert.ok(files.length >= 6);
});

test("no network-capable modules or APIs are used", () => {
	const forbidden = [
		/(?:from|require\(|import\()\s*["'](?:node:)?(?:net|http|https|http2|tls|dgram|dns|cluster|worker_threads|inspector)["']/,
		/\bfetch\s*\(/,
		/\bXMLHttpRequest\b/,
		/\bWebSocket\b/,
		/\bsendBeacon\b/,
		/\bEventSource\b/,
		/https?:\/\/(?!json\.schemastore\.org)/,
	];
	for (const [name, text] of files) {
		for (const re of forbidden) assert.doesNotMatch(text, re, `${name} matches ${re}`);
	}
});

test("child processes are limited to `git` (runtime) and `node` (omp hook)", () => {
	const call = /\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\(/g;
	const literal = /\b(?:spawn|spawnSync|exec|execSync|execFile|execFileSync|fork)\(\s*(["'])([^"']+)\1/;
	for (const [name, text] of files) {
		for (const m of text.matchAll(call)) {
			const rest = text.slice(m.index);
			const lit = rest.match(literal);
			assert.ok(lit && ["git", "node"].includes(lit[2]), `${name}: unexpected child process call near "${rest.slice(0, 40)}"`);
		}
		if (name.startsWith("src/") || name.startsWith("bin/")) assert.doesNotMatch(text, /child_process/, `${name} must not spawn processes`);
	}
});

test("the package has no dependencies and no install-time scripts", () => {
	const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8"));
	for (const key of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "bundledDependencies"]) {
		assert.equal(pkg[key], undefined, `package.json must not declare ${key}`);
	}
	for (const hook of ["preinstall", "install", "postinstall", "prepare", "prepublish"]) {
		assert.equal(pkg.scripts?.[hook], undefined, `package.json must not define scripts.${hook}`);
	}
});

test("the published file list excludes everything but the product", () => {
	const pkg = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8"));
	assert.deepEqual([...pkg.files].sort(), [".agents", ".claude-plugin", "LICENSE", "PRIVACY.md", "README.md", "bin", "hooks", "plugin.json", "runtime", "skills", "src", "templates"]);
});
