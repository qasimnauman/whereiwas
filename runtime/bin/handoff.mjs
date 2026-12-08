#!/usr/bin/env node
// agent-handoff runtime. Vendored into a project's .handoff/ directory by `agent-handoff init`.
// Zero dependencies, no network access, nothing leaves the machine.
//
//   handoff.mjs hook <tool> <event>   hook entry point; JSON payload on stdin
//   handoff.mjs status                refresh AUTO.md and print the full handoff context
//   handoff.mjs note "<text>"         record a manual note (e.g. why you are switching)
//   handoff.mjs purge [--all]         delete recorded data (--all also STATE.md, TASKS.md, config.json)
import { appendFileSync, readFileSync } from "node:fs";
import { defaultResponse, extract, kindOf, startResponse, TOOLS } from "../lib/adapters.mjs";
import { appendEvent, buildContext, clip, loadConfig, PATHS, purge, redact, writeAuto } from "../lib/store.mjs";

// Tools whose calls change nothing; logging them only adds noise.
const READ_ONLY = /^(read|view|grep|glob|find|ls|list|search|web|fetch|todo|task|cat)/i;

const compact = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ""));

function readStdin() {
	try {
		return readFileSync(0, "utf8");
	} catch {
		return "";
	}
}

function respond(obj) {
	if (obj) process.stdout.write(`${JSON.stringify(obj)}\n`);
}

function hook(tool, event) {
	if (!TOOLS.includes(tool) || !event) throw new Error(`usage: hook <${TOOLS.join("|")}> <event>`);
	let payload = {};
	try {
		const raw = readStdin().trim();
		if (raw) payload = JSON.parse(raw);
	} catch {
		// Unparseable payload: still log the event name below.
	}
	const kind = kindOf(tool, event) ?? "other";
	const x = extract(payload, event);
	const cfg = loadConfig();

	let response = defaultResponse(tool, event);
	if (kind === "tool" && x.toolName && READ_ONLY.test(x.toolName)) return respond(response);

	// Rebuild AUTO.md before logging the new start, so it describes the previous session.
	if (kind === "start") writeAuto();

	appendEvent(
		compact({
			ts: new Date().toISOString(),
			tool,
			event,
			kind,
			account: process.env.HANDOFF_ACCOUNT && clip(process.env.HANDOFF_ACCOUNT, 60),
			session: x.session,
			transcript: x.transcript,
			name: x.toolName,
			file: x.file,
			command: cfg.logCommands && x.command ? clip(redact(x.command), 200) : undefined,
			prompt: cfg.logPrompts && x.prompt ? clip(redact(x.prompt), 400) : undefined,
			reason: x.reason,
		}),
	);

	if (kind === "stop" || kind === "fail" || kind === "compact" || kind === "end") writeAuto();
	if (kind === "start") response = startResponse(tool, buildContext()) ?? response;
	respond(response);
}

const [cmd, ...args] = process.argv.slice(2);
try {
	switch (cmd) {
		case "hook":
			hook(args[0], args[1]);
			break;
		case "status":
			writeAuto();
			process.stdout.write(`${buildContext()}\n`);
			break;
		case "note":
			if (!args.length) throw new Error('usage: note "<text>"');
			appendEvent({ ts: new Date().toISOString(), tool: "manual", kind: "note", account: process.env.HANDOFF_ACCOUNT && clip(process.env.HANDOFF_ACCOUNT, 60), text: clip(redact(args.join(" ")), 500) });
			break;
		case "purge": {
			const removed = purge(args.includes("--all"));
			process.stdout.write(removed.length ? `Removed:\n${removed.map(p => `  ${p}`).join("\n")}\n` : "Nothing to remove.\n");
			break;
		}
		default:
			process.stderr.write("usage: handoff.mjs hook <tool> <event> | status | note <text> | purge [--all]\n");
			process.exitCode = 1;
	}
} catch (err) {
	try {
		appendFileSync(PATHS.errors, `${new Date().toISOString()} ${cmd} ${err?.stack ?? err}\n`, { mode: 0o600 });
	} catch {
		// Nothing left to try.
	}
	// A broken hook must never break the host tool.
	process.exitCode = cmd === "hook" ? 0 : 1;
}
