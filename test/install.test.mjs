import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { init, uninstall } from "../src/install.mjs";
import { ensureDir, project, REPO, snapshot, tempDir } from "./helpers.mjs";

const read = (dir, rel) => readFileSync(join(dir, rel), "utf8");
const json = (dir, rel) => JSON.parse(read(dir, rel));

test("init wires every tool, privately by default", () => {
	const dir = project();
	for (const f of [".whereiwas/bin/whereiwas.mjs", ".whereiwas/lib/store.mjs", ".whereiwas/STATE.md", ".whereiwas/TASKS.md", ".codex/hooks.json", ".gemini/settings.json", ".cursor/hooks.json", ".omp/hooks/pre/whereiwas.ts", ".claude/skills/whereiwas/SKILL.md", ".omp/skills/whereiwas/SKILL.md", "GEMINI.md", "CLAUDE.md"]) {
		assert.ok(existsSync(join(dir, f)), `${f} should exist`);
	}
	assert.ok(json(dir, ".claude/settings.local.json").hooks.SessionStart, "claude hooks go to the local settings file");
	assert.ok(!existsSync(join(dir, ".claude/settings.json")));
	assert.match(read(dir, "AGENTS.md"), /whereiwas:start/);
	const ignore = read(dir, ".gitignore");
	assert.match(ignore, /^\.whereiwas\/$/m);
	assert.match(ignore, /^\.codex\/hooks\.json$/m);
});

test("init is idempotent", () => {
	const dir = project();
	const first = snapshot(dir);
	init({ dir });
	assert.deepEqual(snapshot(dir), first);
});

test("Codex SessionStart gets a raised context limit so the handoff context is not truncated", () => {
	const hooks = json(project(), ".codex/hooks.json").hooks;
	assert.equal(hooks.SessionStart[0].hooks[0].additionalContextLimit, 4000);
	assert.equal(hooks.PostToolUse[0].hooks[0].additionalContextLimit, undefined);
});

test("share mode ignores recovered transcript extracts as recorded data", () => {
	assert.match(read(project({ share: true }), ".gitignore"), /^\.whereiwas\/RECOVERED\.md$/m);
});

test("existing user hooks and settings survive init and uninstall", () => {
	const dir = tempDir();
	ensureDir(join(dir, ".claude"));
	const mine = { permissions: { deny: ["Read(./.env)"] }, hooks: { Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }] } };
	writeFileSync(join(dir, ".claude/settings.local.json"), JSON.stringify(mine));
	init({ dir, tools: ["claude"] });

	const merged = json(dir, ".claude/settings.local.json");
	assert.deepEqual(merged.permissions, mine.permissions);
	assert.equal(merged.hooks.Stop.length, 2, "user's Stop hook plus ours");
	assert.ok(merged.hooks.SessionStart);

	uninstall({ dir });
	assert.deepEqual(json(dir, ".claude/settings.local.json"), mine);
});

test("an unparseable config aborts the run before anything is written", () => {
	const dir = tempDir();
	ensureDir(join(dir, ".gemini"));
	writeFileSync(join(dir, ".gemini/settings.json"), "{ // comment\n}");
	assert.throws(() => init({ dir }), /not plain JSON/);
	assert.ok(!existsSync(join(dir, ".whereiwas")));
	assert.ok(!existsSync(join(dir, "AGENTS.md")));
});

test("share mode commits configs and runtime, and ignores only recorded data", () => {
	const dir = project({ share: true });
	assert.ok(json(dir, ".claude/settings.json").hooks.SessionStart);
	const ignore = read(dir, ".gitignore");
	assert.match(ignore, /^\.whereiwas\/LOG\.jsonl$/m);
	assert.doesNotMatch(ignore, /^\.whereiwas\/$/m);
});

test("AGENTS.md keeps existing content and uninstall removes only our block", () => {
	const dir = tempDir();
	writeFileSync(join(dir, "AGENTS.md"), "# My rules\n\nBe kind.\n");
	init({ dir, tools: ["codex"] });
	assert.match(read(dir, "AGENTS.md"), /# My rules[\s\S]*whereiwas:start/);
	uninstall({ dir });
	assert.equal(read(dir, "AGENTS.md"), "# My rules\n\nBe kind.\n");
});

test("uninstall keeps your data unless --purge", () => {
	const dir = project();
	writeFileSync(join(dir, ".whereiwas/STATE.md"), "my notes");
	let r = uninstall({ dir });
	assert.ok(r.keptData);
	assert.equal(read(dir, ".whereiwas/STATE.md"), "my notes");
	assert.ok(!existsSync(join(dir, ".whereiwas/bin")));
	assert.ok(!existsSync(join(dir, ".codex/hooks.json")));
	assert.ok(!existsSync(join(dir, ".claude/skills/whereiwas")));

	init({ dir });
	r = uninstall({ dir, purge: true });
	assert.ok(!existsSync(join(dir, ".whereiwas")));
});

test("unknown tools are rejected", () => {
	assert.throws(() => init({ dir: tempDir(), tools: ["vim"] }), /unknown tool/);
});

test("the package CLI reports bad input with a non-zero exit", () => {
	const cli = join(REPO, "bin/whereiwas.mjs");
	assert.equal(spawnSync(process.execPath, [cli, "--help"]).status, 0);
	const bad = spawnSync(process.execPath, [cli, "init", "--tools", "bogus", "--dir", tempDir()], { encoding: "utf8" });
	assert.equal(bad.status, 1);
	assert.match(bad.stderr, /unknown tool/);
});
