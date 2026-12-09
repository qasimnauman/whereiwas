import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { events, project, run } from "./helpers.mjs";

const additionalContext = r => JSON.parse(r.stdout).hookSpecificOutput.additionalContext;

test("session start injects handoff context for claude, codex and gemini", () => {
	const dir = project();
	for (const [tool, event] of [["claude", "SessionStart"], ["codex", "SessionStart"], ["gemini", "SessionStart"]]) {
		const r = run(dir, ["hook", tool, event], { session_id: "s" });
		assert.equal(r.status, 0);
		assert.match(additionalContext(r), /# Handoff context/);
	}
});

test("cursor gets additional_context at start and valid JSON for other events", () => {
	const dir = project();
	assert.match(JSON.parse(run(dir, ["hook", "cursor", "sessionStart"], {}).stdout).additional_context, /# Handoff context/);
	assert.deepEqual(JSON.parse(run(dir, ["hook", "cursor", "beforeSubmitPrompt"], { prompt: "hi" }).stdout), { continue: true });
	assert.deepEqual(JSON.parse(run(dir, ["hook", "cursor", "afterFileEdit"], { file_path: "a.ts" }).stdout), {});
});

test("secrets in prompts and commands are redacted before they reach disk", () => {
	const dir = project();
	run(dir, ["hook", "claude", "UserPromptSubmit"], { prompt: "use sk-abcdefghijklmnop1234567890 and password=hunter2" });
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Bash", tool_input: { command: "curl -H 'Authorization: Bearer abcdefghijklmnopqrstuvwx' x" } });
	const text = JSON.stringify(events(dir));
	assert.doesNotMatch(text, /sk-abcdefghijklmnop|hunter2|abcdefghijklmnopqrstuvwx/);
	assert.match(text, /\[REDACTED\]/);
});

test("read-only tool calls are not logged", () => {
	const dir = project();
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Read", tool_input: { file_path: "private.txt" } });
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Edit", tool_input: { file_path: "a.ts" } });
	const log = events(dir);
	assert.equal(log.length, 1);
	assert.equal(log[0].file, "a.ts");
});

test("a session with no stop event is reported as cut off; a finished one is not", () => {
	const dir = project();
	run(dir, ["hook", "claude", "SessionStart"], {});
	run(dir, ["hook", "claude", "UserPromptSubmit"], { prompt: "refactor x" });
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Edit", tool_input: { file_path: "a.ts" } });
	assert.match(additionalContext(run(dir, ["hook", "codex", "SessionStart"], {})), /Ended cleanly: NO: cut off/);

	run(dir, ["hook", "codex", "Stop"], {});
	assert.match(additionalContext(run(dir, ["hook", "claude", "SessionStart"], {})), /Ended cleanly: yes/);
});

test("a failed turn is reported with its reason", () => {
	const dir = project();
	run(dir, ["hook", "claude", "StopFailure"], { error: "rate_limit" });
	assert.match(additionalContext(run(dir, ["hook", "gemini", "SessionStart"], {})), /turn failed \(rate_limit\)/);
});

test("hooks never fail the host tool: garbage input and unknown tools exit 0", () => {
	const dir = project();
	const garbage = spawnSync(process.execPath, [join(dir, ".whereiwas/bin/whereiwas.mjs"), "hook", "claude", "Stop"], { input: "not json{", encoding: "utf8" });
	assert.equal(garbage.status, 0);
	assert.equal(run(dir, ["hook", "nosuchtool", "Stop"], {}).status, 0);
	assert.ok(existsSync(join(dir, ".whereiwas/errors.log")), "the failure is recorded locally");
});

test("config and env switches stop prompts and commands being recorded", () => {
	const dir = project();
	writeFileSync(join(dir, ".whereiwas/config.json"), JSON.stringify({ logPrompts: false }));
	run(dir, ["hook", "claude", "UserPromptSubmit"], { prompt: "secret plan" });
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Bash", tool_input: { command: "ls private" } });
	let log = events(dir);
	assert.equal(log[0].prompt, undefined);
	assert.equal(log[1].command, "ls private");

	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Bash", tool_input: { command: "ls other" } }, { WHEREIWAS_LOG_COMMANDS: "0" });
	log = events(dir);
	assert.equal(log.at(-1).command, undefined);
});

test("purge deletes recorded data; --all also deletes STATE.md", () => {
	const dir = project();
	run(dir, ["hook", "claude", "Stop"], {});
	assert.ok(existsSync(join(dir, ".whereiwas/LOG.jsonl")));
	run(dir, ["purge"]);
	assert.ok(!existsSync(join(dir, ".whereiwas/LOG.jsonl")));
	assert.ok(!existsSync(join(dir, ".whereiwas/AUTO.md")));
	assert.ok(existsSync(join(dir, ".whereiwas/STATE.md")));
	run(dir, ["purge", "--all"]);
	assert.ok(!existsSync(join(dir, ".whereiwas/STATE.md")));
});

test("recorded files are private to the owner on POSIX", { skip: process.platform === "win32" }, () => {
	const dir = project();
	run(dir, ["hook", "claude", "Stop"], {});
	assert.equal(statSync(join(dir, ".whereiwas/LOG.jsonl")).mode & 0o077, 0);
});
