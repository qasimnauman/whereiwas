import assert from "node:assert/strict";
import { readFileSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { extract } from "../runtime/lib/adapters.mjs";
import { events, git, project, run } from "./helpers.mjs";

const context = r => JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
const start = (dir, tool = "claude", payload = {}) => context(run(dir, ["hook", tool, "SessionStart"], payload));
const auto = dir => readFileSync(join(dir, ".whereiwas/AUTO.md"), "utf8");

test("adapters: typed error and details become the reason; final assistant text is captured", () => {
	assert.equal(extract({ error: "rate_limit", error_details: "5-hour limit" }, "StopFailure").reason, "rate_limit: 5-hour limit");
	assert.equal(extract({ source: "compact" }, "SessionStart").reason, "compact");
	assert.equal(extract({ last_assistant_message: "done" }, "Stop").assistant, "done");
	assert.equal(extract({ prompt_response: "gemini done" }, "AfterAgent").assistant, "gemini done");
});

test("the last assistant message is recorded, redacted, and can be switched off", () => {
	const dir = project();
	run(dir, ["hook", "claude", "Stop"], { last_assistant_message: "Parser finished; key sk-abcdefghijklmnop1234567890 leaked?" });
	assert.match(auto(dir), /Last assistant message \(claude\): Parser finished; key \[REDACTED\]/);

	const off = project();
	run(off, ["hook", "claude", "Stop"], { last_assistant_message: "private thoughts" }, { WHEREIWAS_LOG_ASSISTANT: "0" });
	assert.doesNotMatch(auto(off), /private thoughts/);
});

test("drift: commits made since the last session are reported with the files they changed", () => {
	const dir = project();
	git(dir, "init", "-q", "-b", "main");
	writeFileSync(join(dir, "a.txt"), "one");
	git(dir, "add", "a.txt");
	git(dir, "commit", "-q", "-m", "one");
	run(dir, ["hook", "claude", "Stop"], {});

	writeFileSync(join(dir, "b.txt"), "two");
	git(dir, "add", "b.txt");
	git(dir, "commit", "-q", "-m", "two");
	const ctx = start(dir, "codex");
	assert.match(ctx, /1 commit\(s\) since the last recorded session activity/);
	assert.match(ctx, /Files changed by those commits: b\.txt/);
});

test("drift: no new commits is stated plainly", () => {
	const dir = project();
	git(dir, "init", "-q", "-b", "main");
	writeFileSync(join(dir, "a.txt"), "one");
	git(dir, "add", "a.txt");
	git(dir, "commit", "-q", "-m", "one");
	run(dir, ["hook", "claude", "Stop"], {});
	assert.match(start(dir, "codex"), /No commits since the last recorded session activity/);
});

test("STATE.md freshness: edits recorded after it was written mark it stale; edits to .whereiwas itself do not", () => {
	const dir = project();
	const state = join(dir, ".whereiwas/STATE.md");
	const past = new Date(Date.now() - 3_600_000);
	utimesSync(state, past, past);
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Edit", tool_input: { file_path: ".whereiwas/STATE.md" } });
	assert.match(start(dir), /STATE\.md is current relative to recorded edits/);

	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Edit", tool_input: { file_path: "src/a.ts" } });
	assert.match(start(dir), /1 edit event\(s\) were recorded after it\. It is probably stale/);

	const future = new Date(Date.now() + 60_000);
	utimesSync(state, future, future);
	assert.match(start(dir), /STATE\.md is current relative to recorded edits/);
});

test("failure ledger: failures are grouped per tool and account, and `limit` records manual ones", () => {
	const dir = project();
	run(dir, ["hook", "claude", "StopFailure"], { error: "rate_limit", error_details: "5-hour limit" }, { WHEREIWAS_ACCOUNT: "work" });
	run(dir, ["hook", "claude", "StopFailure"], { error: "rate_limit" }, { WHEREIWAS_ACCOUNT: "work" });
	const manual = run(dir, ["limit", "codex", "--account", "personal", "--resets", "19:00"]);
	assert.equal(manual.status, 0);

	const ctx = start(dir, "gemini");
	assert.match(ctx, /claude \(account: work\): 2 failure\(s\), last .* \(rate_limit\)/);
	assert.match(ctx, /codex \(account: personal\): 1 failure\(s\), last .* \(rate_limit, resets 19:00 \(recorded manually\)\)/);
	assert.equal(events(dir).find(e => e.event === "manual-limit").kind, "fail");
});

test("`limit` rejects unknown tools with a usage error", () => {
	const r = run(project(), ["limit", "vim"]);
	assert.equal(r.status, 1);
	assert.match(r.stderr, /usage: limit/);
});

test("injected context masks credential-shaped strings a model wrote into STATE.md, and says so", () => {
	const dir = project();
	writeFileSync(join(dir, ".whereiwas/STATE.md"), "# STATE\nDeploy with api_key=sk-test-abcdefghijklmnopqrstuvwxyz\n");
	const ctx = start(dir);
	assert.doesNotMatch(ctx, /sk-test-abcdefghijklmnop/);
	assert.match(ctx, /WARNING: 1 possible secret\(s\) in \.whereiwas files were masked/);
});

test("compaction restart is not reported as a cut-off session", () => {
	const dir = project();
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Edit", tool_input: { file_path: "a.ts" } });
	run(dir, ["hook", "claude", "PreCompact"], {});
	const ctx = start(dir, "claude", { source: "compact" });
	assert.match(ctx, /same session continuing after context compaction/);
	assert.doesNotMatch(ctx, /Ended cleanly: NO/);
});
