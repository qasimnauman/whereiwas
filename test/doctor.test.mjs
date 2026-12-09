import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { git, project, run } from "./helpers.mjs";

test("doctor separates configured from actually-seen tools", () => {
	const dir = project();
	let r = run(dir, ["doctor"]);
	assert.equal(r.status, 0);
	assert.match(r.stdout, /claude: configured, never seen/);
	assert.match(r.stdout, /codex: configured, never seen\. open \/hooks/);

	run(dir, ["hook", "claude", "SessionStart"], {});
	r = run(dir, ["doctor"]);
	assert.match(r.stdout, /claude: seen 1 event\(s\)/);
	assert.match(r.stdout, /codex: configured, never seen/);
});

test("doctor reports tools that are not configured here", () => {
	const dir = project({ tools: ["claude"] });
	assert.match(run(dir, ["doctor"]).stdout, /cursor: not configured here/);
});

test("doctor fails when recorded data is tracked by git, and passes when it is ignored", () => {
	const dir = project();
	git(dir, "init", "-q", "-b", "main");
	run(dir, ["hook", "claude", "Stop"], {});
	let r = run(dir, ["doctor"]);
	assert.equal(r.status, 0);
	assert.match(r.stdout, /no recorded data is tracked by git/);
	assert.match(r.stdout, /LOG\.jsonl is git-ignored/);

	git(dir, "add", "-f", ".whereiwas/LOG.jsonl");
	r = run(dir, ["doctor"]);
	assert.equal(r.status, 1);
	assert.match(r.stdout, /recorded data is tracked by git: \.whereiwas\/LOG\.jsonl/);
});

test("doctor warns about secrets in handoff files but does not fail", () => {
	const dir = project();
	writeFileSync(join(dir, ".whereiwas/TASKS.md"), "- deploy with password=hunter2hunter2\n");
	const r = run(dir, ["doctor"]);
	assert.equal(r.status, 0);
	assert.match(r.stdout, /TASKS\.md contains something that looks like a secret/);
});

test("outside a git repository the git checks are skipped, not failed", () => {
	const r = run(project(), ["doctor"]);
	assert.equal(r.status, 0);
	assert.match(r.stdout, /not a git repository/);
});
