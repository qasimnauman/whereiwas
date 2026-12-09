import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { init } from "../src/install.mjs";
import { slug } from "../runtime/lib/team.mjs";
import { git, project, run, tempDir } from "./helpers.mjs";

/** Install in team mode as `user`: the installer reads the developer name from the environment. */
function teamProject(user = "alice", opts = {}) {
	const dir = tempDir();
	const before = process.env.WHEREIWAS_USER;
	process.env.WHEREIWAS_USER = user;
	try {
		init({ dir, team: true, ...opts });
	} finally {
		if (before === undefined) delete process.env.WHEREIWAS_USER;
		else process.env.WHEREIWAS_USER = before;
	}
	return dir;
}

const as = user => ({ WHEREIWAS_USER: user });
const notes = (dir, user, file) => join(dir, ".whereiwas/team", user, file);

function writeNotes(dir, user, { state, tasks }) {
	mkdirSync(join(dir, ".whereiwas/team", user), { recursive: true });
	if (state !== undefined) writeFileSync(notes(dir, user, "STATE.md"), state);
	if (tasks !== undefined) writeFileSync(notes(dir, user, "TASKS.md"), tasks);
}

test("slug keeps only safe characters and never allows path traversal", () => {
	assert.equal(slug("Alice Smith"), "alice-smith");
	assert.equal(slug("../../etc"), "etc");
	assert.equal(slug("a/b\\c"), "a-b-c");
	assert.equal(slug("***"), "");
	assert.equal(slug(undefined), "");
	assert.equal(slug("x".repeat(100)).length, 40);
});

test("init --team creates team.json and the developer's own notes, not the shared ones", () => {
	const dir = teamProject("alice");
	assert.deepEqual(JSON.parse(readFileSync(join(dir, ".whereiwas/team.json"), "utf8")), { version: 1 });
	assert.ok(existsSync(notes(dir, "alice", "STATE.md")));
	assert.ok(existsSync(notes(dir, "alice", "TASKS.md")));
	assert.ok(!existsSync(join(dir, ".whereiwas/STATE.md")));
	assert.match(readFileSync(join(dir, "AGENTS.md"), "utf8"), /team mode/);
});

test("team mode commits notes and runtime but ignores recorded data and personal config", () => {
	const dir = teamProject("alice");
	git(dir, "init", "-q", "-b", "main");
	run(dir, ["status"], undefined, as("alice"));
	writeFileSync(join(dir, ".whereiwas/config.json"), '{"debug":true}');
	git(dir, "add", "-A");
	const tracked = git(dir, "ls-files").stdout.split("\n");
	assert.ok(tracked.includes(".whereiwas/team.json"));
	assert.ok(tracked.includes(".whereiwas/team/alice/STATE.md"));
	assert.ok(tracked.includes(".whereiwas/bin/whereiwas.mjs"));
	for (const f of [".whereiwas/AUTO.md", ".whereiwas/LOG.jsonl", ".whereiwas/config.json"]) assert.ok(!tracked.includes(f), `${f} must stay local`);
});

test("init --team moves existing shared notes into the installer's own folder", () => {
	const dir = project({ share: true });
	writeFileSync(join(dir, ".whereiwas/STATE.md"), "# STATE\n\n## Current task\nfinish the parser\n");
	const before = process.env.WHEREIWAS_USER;
	process.env.WHEREIWAS_USER = "alice";
	let result;
	try {
		result = init({ dir, team: true });
	} finally {
		if (before === undefined) delete process.env.WHEREIWAS_USER;
		else process.env.WHEREIWAS_USER = before;
	}
	assert.equal(result.migrated, true);
	assert.match(readFileSync(notes(dir, "alice", "STATE.md"), "utf8"), /finish the parser/);
	assert.ok(!existsSync(join(dir, ".whereiwas/STATE.md")));
});

test("a re-run without --team keeps team mode and does not recreate shared notes", () => {
	const dir = teamProject("alice");
	const before = process.env.WHEREIWAS_USER;
	process.env.WHEREIWAS_USER = "alice";
	try {
		init({ dir });
	} finally {
		if (before === undefined) delete process.env.WHEREIWAS_USER;
		else process.env.WHEREIWAS_USER = before;
	}
	assert.ok(!existsSync(join(dir, ".whereiwas/STATE.md")));
	assert.ok(existsSync(join(dir, ".whereiwas/team.json")));
});

test("session context names your files and summarises teammates, without echoing your own notes twice", () => {
	const dir = teamProject("alice");
	writeNotes(dir, "alice", { state: "# STATE\n\n## Current task\nALICE-OWN-MARKER\n" });
	writeNotes(dir, "bob", {
		state: "# STATE\n\n## Current task\nmigrate the billing tables\n\n## Next steps\n1. add the backfill job\n",
		tasks: "# TASKS\n\n## In progress\n- [ ] billing backfill\n\n## To do\n- unrelated\n",
	});
	const out = run(dir, ["status"], undefined, as("alice")).stdout;
	assert.match(out, /Team mode: you are "alice"/);
	assert.match(out, /\.whereiwas\/team\/alice\/STATE\.md/);
	assert.match(out, /### bob/);
	assert.match(out, /Current task: migrate the billing tables/);
	assert.match(out, /Next steps: add the backfill job/);
	assert.match(out, /In progress: billing backfill/);
	assert.doesNotMatch(out, /unrelated/, "only the in-progress section of a teammate is summarised");
	assert.doesNotMatch(out, /### alice/);
	assert.equal(out.match(/ALICE-OWN-MARKER/g).length, 1);
});

test("a developer who just pulled gets their own folder seeded on first use", () => {
	const dir = teamProject("alice");
	assert.ok(!existsSync(join(dir, ".whereiwas/team/bob")));
	const out = run(dir, ["status"], undefined, as("bob")).stdout;
	assert.ok(existsSync(notes(dir, "bob", "STATE.md")));
	assert.ok(existsSync(notes(dir, "bob", "TASKS.md")));
	assert.match(out, /you are "bob"/);
	assert.match(out, /### alice/);
	assert.match(out, /\(no notes yet\)/, "a template that was never edited is not reported as work");
});

test("secrets in a teammate's notes are masked in the context and flagged by doctor", () => {
	const dir = teamProject("alice");
	const secret = "sk-abcdefghijklmnopqrstuvwx";
	writeNotes(dir, "bob", { state: `# STATE\n\n## Current task\nuse key ${secret} for the API\n` });
	const out = run(dir, ["status"], undefined, as("alice")).stdout;
	assert.ok(!out.includes(secret));
	assert.match(out, /possible secret/);
	assert.match(run(dir, ["doctor"], undefined, as("alice")).stdout, /team\/bob\/STATE\.md contains something that looks like a secret/);
});

test("a teammate folder that is a symlink is ignored", (t) => {
	const dir = teamProject("alice");
	const outside = tempDir();
	writeFileSync(join(outside, "STATE.md"), "# STATE\n\n## Current task\nOUTSIDE-MARKER\n");
	try {
		symlinkSync(outside, join(dir, ".whereiwas/team/mallory"), "dir");
	} catch {
		t.skip("symlinks are not available here");
		return;
	}
	const out = run(dir, ["status"], undefined, as("alice")).stdout;
	assert.doesNotMatch(out, /OUTSIDE-MARKER|mallory/);
});

test("teammate folders with unsafe names are ignored", () => {
	const dir = teamProject("alice");
	writeNotes(dir, "Bad Name", { state: "# STATE\n\n## Current task\nBAD-NAME-MARKER\n" });
	assert.doesNotMatch(run(dir, ["status"], undefined, as("alice")).stdout, /BAD-NAME-MARKER|Bad Name/);
});

test("a symlinked STATE.md inside a teammate folder is not followed", (t) => {
	const dir = teamProject("alice");
	const outside = join(tempDir(), "secret.txt");
	writeFileSync(outside, "SYMLINK-MARKER");
	mkdirSync(join(dir, ".whereiwas/team/bob"), { recursive: true });
	try {
		symlinkSync(outside, notes(dir, "bob", "STATE.md"), "file");
	} catch {
		t.skip("symlinks are not available here");
		return;
	}
	assert.doesNotMatch(run(dir, ["status"], undefined, as("alice")).stdout, /SYMLINK-MARKER/);
});

test("`team` lists everyone and marks you; without team mode it explains how to turn it on", () => {
	const dir = teamProject("alice");
	writeNotes(dir, "bob", { state: "# STATE\n\n## Current task\nship the importer\n" });
	const out = run(dir, ["team"], undefined, as("alice")).stdout;
	assert.match(out, /alice \(you\)/);
	assert.match(out, /^bob$/m);
	assert.match(out, /now: ship the importer/);

	const solo = project();
	const msg = run(solo, ["team"]).stdout;
	assert.match(msg, /init --team/);
});

test("purge --all removes only your own notes", () => {
	const dir = teamProject("alice");
	writeNotes(dir, "bob", { state: "# STATE\n\n## Current task\nkeep me\n", tasks: "# TASKS\n" });
	run(dir, ["purge", "--all"], undefined, as("alice"));
	assert.ok(!existsSync(notes(dir, "alice", "STATE.md")));
	assert.match(readFileSync(notes(dir, "bob", "STATE.md"), "utf8"), /keep me/);
	assert.ok(existsSync(join(dir, ".whereiwas/team.json")), "purge --all removes your notes, not the project's team setting");
});

test("doctor reports who you are, the teammates, and uncommitted notes", () => {
	const dir = teamProject("alice");
	git(dir, "init", "-q", "-b", "main");
	writeNotes(dir, "bob", { state: "# STATE\n" });
	const out = run(dir, ["doctor"], undefined, as("alice")).stdout;
	assert.match(out, /team mode: you are "alice"; 1 teammate\(s\): bob/);
	assert.match(out, /your notes .* are not committed yet/);
	git(dir, "add", "-A");
	assert.match(run(dir, ["doctor"], undefined, as("alice")).stdout, /your STATE\.md is committed/);
});

test("without team.json nothing about team mode appears", () => {
	const dir = project();
	const out = run(dir, ["status"]).stdout;
	assert.doesNotMatch(out, /Team mode|## Teammates/);
	assert.ok(existsSync(join(dir, ".whereiwas/STATE.md")));
	assert.ok(!existsSync(join(dir, ".whereiwas/team")));
});
