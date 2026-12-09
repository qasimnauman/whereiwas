import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { events, project, run } from "./helpers.mjs";

const report = (dir, env) => run(dir, ["doctor", "--report"], undefined, env).stdout;

test("debug mode records payload field names, never values", () => {
	const dir = project();
	run(dir, ["hook", "claude", "UserPromptSubmit"], { session_id: "s1", prompt: "my secret plan", extra_field: "x" }, { WHEREIWAS_DEBUG: "1" });
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Edit", tool_input: { file_path: "a.ts", old_string: "q" } }, { WHEREIWAS_DEBUG: "1" });
	const [prompt, tool] = events(dir);
	assert.equal(prompt.keys, "extra_field,prompt,session_id");
	assert.equal(tool.inputKeys, "file_path,old_string");
	assert.doesNotMatch(JSON.stringify([prompt.keys, tool.inputKeys]), /secret plan/);
});

test("without debug, no field names are recorded", () => {
	const dir = project();
	run(dir, ["hook", "claude", "UserPromptSubmit"], { session_id: "s1", prompt: "hi" });
	assert.equal(events(dir)[0].keys, undefined);
});

test("config.json can enable debug, and unsafe key names are dropped", () => {
	const dir = project();
	writeFileSync(join(dir, ".whereiwas/config.json"), JSON.stringify({ debug: true }));
	run(dir, ["hook", "cursor", "afterFileEdit"], { file_path: "a", "has space/and:odd": 1, ok_key: 2 });
	assert.equal(events(dir)[0].keys, "file_path,ok_key");
});

test("report shows lifecycle gaps, unmapped events and field names", () => {
	const dir = project();
	const env = { WHEREIWAS_DEBUG: "1" };
	run(dir, ["hook", "codex", "SessionStart"], { session_id: "c1", source: "startup", cwd: "/x" }, env);
	run(dir, ["hook", "codex", "UserPromptSubmit"], { session_id: "c1", prompt: "p" }, env);
	run(dir, ["hook", "codex", "PermissionRequest"], { session_id: "c1" }, env);
	const text = report(dir, env);
	assert.match(text, /## codex[\s\S]*Lifecycle seen: start, prompt; NOT seen: tool, stop/);
	assert.match(text, /`PermissionRequest` x1 \(kind: other, UNMAPPED\)/);
	assert.match(text, /payload fields: cwd, session_id, source/);
	assert.match(text, /## claude\nNo events received\./);
	assert.match(text, /debug \(payload field names\): on/);
});

test("report warns when debug was off", () => {
	const dir = project();
	run(dir, ["hook", "claude", "Stop"], {});
	assert.match(report(dir), /debug \(payload field names\): OFF/);
});

test("report is content-free: no prompts, replies, commands, file paths, transcript paths or accounts' secrets", () => {
	const dir = project();
	const env = { WHEREIWAS_DEBUG: "1", WHEREIWAS_ACCOUNT: "work" };
	run(dir, ["hook", "claude", "UserPromptSubmit"], { session_id: "s", transcript_path: "/home/u/.claude/projects/SECRETPROJ/t.jsonl", prompt: "PROMPTTEXT" }, env);
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Bash", tool_input: { command: "COMMANDTEXT --flag" } }, env);
	run(dir, ["hook", "claude", "PostToolUse"], { tool_name: "Edit", tool_input: { file_path: "src/FILEPATH.ts" } }, env);
	run(dir, ["hook", "claude", "Stop"], { last_assistant_message: "REPLYTEXT" }, env);
	run(dir, ["note", "NOTETEXT"], undefined, env);
	const text = report(dir, env);
	for (const leak of ["PROMPTTEXT", "COMMANDTEXT", "FILEPATH", "REPLYTEXT", "SECRETPROJ", "NOTETEXT"]) assert.ok(!text.includes(leak), `report leaked ${leak}`);
	assert.match(text, /Account labels seen: work/);
});

test("report summarises local errors without absolute paths", () => {
	const dir = project();
	run(dir, ["hook", "nosuchtool", "Stop"], {});
	const text = report(dir);
	assert.match(text, /1 error line\(s\)\. Last: /);
	assert.ok(!text.includes(dir), "project path must be scrubbed");
});
