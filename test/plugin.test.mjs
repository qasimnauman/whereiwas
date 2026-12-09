import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { init } from "../src/install.mjs";
import { buildGeminiExtension, pluginDrift, pluginFiles } from "../src/plugin.mjs";
import { git, REPO, tempDir } from "./helpers.mjs";

const readJson = (...parts) => JSON.parse(readFileSync(join(REPO, ...parts), "utf8"));
const pkg = readJson("package.json");

/** A plugin directory laid out like an installed plugin: runtime/ and templates/ side by side, outside any project. */
function pluginDir() {
	const dir = tempDir();
	cpSync(join(REPO, "runtime"), join(dir, "runtime"), { recursive: true });
	cpSync(join(REPO, "templates"), join(dir, "templates"), { recursive: true });
	return dir;
}

function gitProject() {
	const dir = tempDir();
	git(dir, "init", "-q", "-b", "main");
	return dir;
}

function runPlugin(plugin, cwd, args, payload, env = {}) {
	return spawnSync(process.execPath, [join(plugin, "runtime/bin/whereiwas.mjs"), ...args], {
		cwd,
		input: payload === undefined ? "" : JSON.stringify(payload),
		encoding: "utf8",
		env: { ...process.env, CLAUDE_PROJECT_DIR: "", WHEREIWAS_PROJECT: "", WHEREIWAS_DISABLE: "", WHEREIWAS_DEBUG: "", ...env },
	});
}

const context = r => JSON.parse(r.stdout).hookSpecificOutput.additionalContext;

test("manifests are valid JSON and agree on name and version", () => {
	for (const file of [".claude-plugin/plugin.json", "plugin.json"]) {
		const m = readJson(file);
		assert.equal(m.name, pkg.name, file);
		assert.equal(m.version, pkg.version, file);
	}
	assert.equal(readJson(".claude-plugin/marketplace.json").plugins[0].version, pkg.version);
	assert.equal(readJson(".agents/plugins/marketplace.json").plugins[0].version, pkg.version);
	assert.equal(readJson("plugin.json").extensions["com.openai"].hooks, "./hooks/codex.json");
	assert.deepEqual(pkg.omp.extensions, ["./hooks/omp.ts"]);
});

test("every path a manifest points at exists", () => {
	assert.ok(existsSync(join(REPO, "hooks/codex.json")));
	assert.ok(existsSync(join(REPO, "hooks/omp.ts")));
	assert.ok(existsSync(join(REPO, "hooks/hooks.json")));
	assert.ok(existsSync(join(REPO, "skills/whereiwas/SKILL.md")));
	assert.equal(readJson(".claude-plugin/marketplace.json").plugins[0].source, "./");
	assert.equal(readJson(".agents/plugins/marketplace.json").plugins[0].source.path, "./");
});

test("the skill's name matches its directory and it has a description (Agent Skills rule)", () => {
	const text = readFileSync(join(REPO, "skills/whereiwas/SKILL.md"), "utf8");
	assert.match(text, /^---\nname: whereiwas\ndescription: .{40,}\n---\n/);
});

test("committed plugin hook files are in sync with the generator", () => {
	assert.deepEqual(pluginDrift(), [], "run: npm run build:plugin");
});

test("plugin hook files call the runtime through each tool's plugin root variable, under the right tool label", () => {
	const claude = readJson("hooks/hooks.json").hooks;
	assert.deepEqual(Object.keys(claude).sort(), ["PostToolUse", "PreCompact", "SessionEnd", "SessionStart", "Stop", "StopFailure", "UserPromptSubmit"]);
	for (const groups of Object.values(claude)) {
		const h = groups[0].hooks[0];
		assert.equal(h.command, "node");
		assert.match(h.args[0], /^\$\{CLAUDE_PLUGIN_ROOT\}\/runtime\/bin\/whereiwas\.mjs$/);
		assert.equal(h.args[2], "claude");
	}
	const codex = readJson("hooks/codex.json").hooks;
	for (const groups of Object.values(codex)) assert.match(groups[0].hooks[0].command, /^node "\$\{PLUGIN_ROOT\}\/runtime\/bin\/whereiwas\.mjs" hook codex \w+$/);
	assert.equal(codex.SessionStart[0].hooks[0].additionalContextLimit, 4000);
});

test("plugin mode creates the data folder in the project, not in the plugin, and keeps it out of git locally", () => {
	const plugin = pluginDir();
	const project = gitProject();
	const r = runPlugin(plugin, project, ["hook", "claude", "SessionStart"], { session_id: "s1" });
	assert.equal(r.status, 0);

	for (const f of ["STATE.md", "TASKS.md", "AUTO.md", "LOG.jsonl"]) assert.ok(existsSync(join(project, ".whereiwas", f)), f);
	assert.deepEqual(readdirSync(plugin).sort(), ["runtime", "templates"], "nothing is written into the plugin directory");
	assert.match(readFileSync(join(project, ".git/info/exclude"), "utf8"), /^\.whereiwas\/$/m);
	assert.equal(git(project, "status", "--short").stdout.trim(), "", ".whereiwas must not show up as untracked");
});

test("plugin mode context names the exact CLI path and states the protocol", () => {
	const plugin = pluginDir();
	const ctx = context(runPlugin(plugin, gitProject(), ["hook", "claude", "SessionStart"], {}));
	assert.ok(ctx.includes(join(plugin, "runtime", "bin", "whereiwas.mjs")), "CLI path");
	assert.match(ctx, /Protocol: update STATE\.md and TASKS\.md at every checkpoint/);
});

test("plugin mode finds the project from a subdirectory and from CLAUDE_PROJECT_DIR", () => {
	const plugin = pluginDir();
	const project = gitProject();
	const sub = join(project, "src", "deep");
	mkdirSync(sub, { recursive: true });
	runPlugin(plugin, sub, ["hook", "claude", "Stop"], {});
	assert.ok(existsSync(join(project, ".whereiwas/LOG.jsonl")), "walked up to the git root");

	const other = gitProject();
	runPlugin(plugin, tempDir(), ["hook", "claude", "Stop"], {}, { CLAUDE_PROJECT_DIR: other });
	assert.ok(existsSync(join(other, ".whereiwas/LOG.jsonl")), "used CLAUDE_PROJECT_DIR");
});

test("a plugin copy yields to a project install, so events are not recorded twice", () => {
	const plugin = pluginDir();
	const project = gitProject();
	init({ dir: project, tools: ["claude"] });
	const r = runPlugin(plugin, project, ["hook", "claude", "UserPromptSubmit"], { prompt: "hello" });
	assert.equal(r.status, 0);
	assert.ok(!existsSync(join(project, ".whereiwas/LOG.jsonl")), "the plugin copy recorded nothing");
});

test("a project can opt out: config enabled=false and WHEREIWAS_DISABLE=1 make hooks do nothing and write nothing", () => {
	const plugin = pluginDir();

	const byConfig = gitProject();
	mkdirSync(join(byConfig, ".whereiwas"));
	writeFileSync(join(byConfig, ".whereiwas/config.json"), JSON.stringify({ enabled: false }));
	assert.equal(runPlugin(plugin, byConfig, ["hook", "claude", "SessionStart"], {}).stdout, "");
	assert.deepEqual(readdirSync(join(byConfig, ".whereiwas")), ["config.json"]);

	const byEnv = gitProject();
	runPlugin(plugin, byEnv, ["hook", "claude", "SessionStart"], {}, { WHEREIWAS_DISABLE: "1" });
	assert.ok(!existsSync(join(byEnv, ".whereiwas")), "no folder was created");
});

test("plugin mode works outside a git repository without touching anything but .whereiwas", () => {
	const plugin = pluginDir();
	const dir = tempDir();
	const r = runPlugin(plugin, dir, ["hook", "claude", "SessionStart"], {});
	assert.equal(r.status, 0);
	assert.deepEqual(readdirSync(dir), [".whereiwas"]);
});

test("doctor reports plugin mode and treats plugin-covered tools as configured", () => {
	const plugin = pluginDir();
	const project = gitProject();
	runPlugin(plugin, project, ["hook", "claude", "Stop"], {});
	const out = runPlugin(plugin, project, ["doctor"], undefined).stdout;
	assert.match(out, /install mode: plugin/);
	assert.match(out, /claude: seen 1 event\(s\)/);
	assert.match(out, /codex: configured, never seen/);
	assert.match(out, /cursor: not configured here/);
});

test("the Gemini extension build is self-contained and its hook file uses ${extensionPath}", () => {
	const out = join(tempDir(), "whereiwas");
	buildGeminiExtension(out);
	for (const f of ["gemini-extension.json", "hooks/hooks.json", "runtime/bin/whereiwas.mjs", "templates/STATE.md", "skills/whereiwas/SKILL.md", "LICENSE"]) assert.ok(existsSync(join(out, f)), f);
	const manifest = JSON.parse(readFileSync(join(out, "gemini-extension.json"), "utf8"));
	assert.equal(manifest.name, "whereiwas");
	assert.equal(manifest.version, pkg.version);
	const hooks = JSON.parse(readFileSync(join(out, "hooks/hooks.json"), "utf8")).hooks;
	assert.ok(hooks.BeforeAgent && hooks.AfterTool && hooks.SessionStart);
	assert.match(hooks.SessionStart[0].hooks[0].command, /^node "\$\{extensionPath\}\/runtime\/bin\/whereiwas\.mjs" hook gemini SessionStart$/);
	assert.equal(hooks.SessionStart[0].hooks[0].timeout, 10000);
});

test("generator output is deterministic and covers claude and codex only", () => {
	assert.deepEqual([...pluginFiles().keys()].sort(), ["hooks/codex.json", "hooks/hooks.json"]);
});
