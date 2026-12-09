import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { project, run, tempDir } from "./helpers.mjs";

const context = r => JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
const jsonl = records => `${records.map(r => (typeof r === "string" ? r : JSON.stringify(r))).join("\n")}\n`;

/** A synthetic transcript in the shape Claude Code writes (user/assistant records with tool_use blocks). */
function claudeTranscript() {
	const file = join(tempDir(), "session.jsonl");
	writeFileSync(
		file,
		jsonl([
			{ type: "user", timestamp: "2026-01-01T10:00:00Z", message: { role: "user", content: "please refactor the parser" } },
			{ type: "user", message: { role: "user", content: "<system-reminder>ignore me</system-reminder>" } },
			{ type: "user", isMeta: true, message: { role: "user", content: "meta turn" } },
			{
				type: "assistant",
				timestamp: "2026-01-01T10:05:00Z",
				message: {
					role: "assistant",
					content: [
						{ type: "thinking", thinking: "private reasoning" },
						{ type: "text", text: "Working on it. key sk-abcdefghijklmnop1234567890" },
						{ type: "tool_use", name: "Edit", input: { file_path: "src/parser.ts" } },
						{ type: "tool_use", name: "TodoWrite", input: { todos: [{ content: "write tests", status: "pending" }, { content: "finished thing", status: "completed" }] } },
						{ type: "tool_use", name: "Bash", input: { command: "npm test" } },
					],
				},
			},
			{ type: "user", message: { role: "user", content: [{ type: "tool_result", content: "tool output text" }] } },
			"this line is not json",
		]),
	);
	return file;
}

function cutOffSession(dir, transcript) {
	run(dir, ["hook", "claude", "SessionStart"], { session_id: "s1", transcript_path: transcript });
	run(dir, ["hook", "claude", "UserPromptSubmit"], { session_id: "s1", transcript_path: transcript, prompt: "refactor" });
	run(dir, ["hook", "claude", "PostToolUse"], { session_id: "s1", transcript_path: transcript, tool_name: "Edit", tool_input: { file_path: "src/parser.ts" } });
}

test("a cut-off session is recovered from its transcript into the next session's context", () => {
	const dir = project();
	cutOffSession(dir, claudeTranscript());
	const ctx = context(run(dir, ["hook", "codex", "SessionStart"], {}));

	assert.match(ctx, /# RECOVERED/);
	assert.match(ctx, /Untrusted/);
	assert.match(ctx, /please refactor the parser/);
	assert.match(ctx, /src\/parser\.ts/);
	assert.match(ctx, /\[pending\] write tests/);
	assert.match(ctx, /`npm test`/);
	assert.doesNotMatch(ctx, /finished thing|ignore me|meta turn|tool output text|private reasoning/);
	assert.doesNotMatch(ctx, /sk-abcdefghijklmnop/);
	assert.ok(existsSync(join(dir, ".whereiwas/RECOVERED.md")));
});

test("a clean session leaves no recovery behind, and removes a stale one", () => {
	const dir = project();
	cutOffSession(dir, claudeTranscript());
	run(dir, ["hook", "codex", "SessionStart"], {});
	assert.ok(existsSync(join(dir, ".whereiwas/RECOVERED.md")));

	run(dir, ["hook", "codex", "Stop"], {});
	const ctx = context(run(dir, ["hook", "claude", "SessionStart"], {}));
	assert.doesNotMatch(ctx, /# RECOVERED/);
	assert.ok(!existsSync(join(dir, ".whereiwas/RECOVERED.md")));
});

test("a missing or unreadable transcript never breaks session start", () => {
	const dir = project();
	cutOffSession(dir, join(tempDir(), "gone.jsonl"));
	const r = run(dir, ["hook", "codex", "SessionStart"], {});
	assert.equal(r.status, 0);
	assert.doesNotMatch(context(r), /# RECOVERED/);
});

test("`recover --file` prints and saves a recovery on demand; bad input is a usage error", () => {
	const dir = project();
	const r = run(dir, ["recover", "--file", claudeTranscript()]);
	assert.equal(r.status, 0);
	assert.match(r.stdout, /please refactor the parser/);
	assert.match(readFileSync(join(dir, ".whereiwas/RECOVERED.md"), "utf8"), /src\/parser\.ts/);

	assert.equal(run(dir, ["recover", "--file", join(tempDir(), "nope.jsonl")]).status, 1);
	assert.equal(run(project(), ["recover"]).status, 1, "no transcript has been reported yet");
});

test("Codex-style rollout records are read on a best-effort basis", () => {
	const file = join(tempDir(), "rollout.jsonl");
	writeFileSync(
		file,
		jsonl([
			{ type: "response_item", timestamp: "2026-01-01T10:00:00Z", payload: { type: "message", role: "user", content: [{ type: "input_text", text: "add retries" }] } },
			{ type: "response_item", payload: { type: "message", role: "assistant", content: [{ type: "output_text", text: "Patching now." }] } },
			{ type: "response_item", payload: { type: "function_call", name: "shell", arguments: JSON.stringify({ command: ["apply_patch", "*** Begin Patch\n*** Update File: lib/retry.js\n@@\n*** End Patch"] }) } },
		]),
	);
	const r = run(project(), ["recover", "--file", file]);
	assert.equal(r.status, 0);
	assert.match(r.stdout, /add retries/);
	assert.match(r.stdout, /lib\/retry\.js/);
});
