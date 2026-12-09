#!/usr/bin/env node
// whereiwas runtime. Vendored into a project's .whereiwas/ directory by `whereiwas init`.
// Zero dependencies, no network access, nothing leaves the machine.
//
//   whereiwas.mjs hook <tool> <event>      hook entry point; JSON payload on stdin
//   whereiwas.mjs status                   refresh AUTO.md and print the full handoff context
//   whereiwas.mjs doctor [--report]        check the install and which tools have actually delivered events; --report prints a shareable, content-free diagnostic
//   whereiwas.mjs recover [--file <path>]  rebuild RECOVERED.md from a tool transcript (default: the last one a hook reported)
//   whereiwas.mjs limit <tool> [--account <label>] [--resets "<text>"]   record that a tool hit a usage limit
//   whereiwas.mjs note "<text>"            record a manual note (e.g. why you are switching)
//   whereiwas.mjs purge [--all]            delete recorded data (--all also STATE.md, TASKS.md, config.json)
//   whereiwas.mjs team                     list the developers in a team project and what each is working on
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { defaultResponse, extract, kindOf, startResponse, TOOLS } from "../lib/adapters.mjs";
import { doctor, report } from "../lib/doctor.mjs";
import { lastTranscript, recoverTranscript, refreshRecovered } from "../lib/recover.mjs";
import { appendEvent, buildContext, clip, gitHead, HOME, loadConfig, PATHS, PRIVATE_FILE, purge, readEvents, redact, TEAM, teamRoster, VENDORED, writeAuto } from "../lib/store.mjs";

// Tools whose calls change nothing; logging them only adds noise.
const READ_ONLY = /^(read|view|grep|glob|find|ls|list|search|web|fetch|todo|task|cat)/i;

const compact = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== ""));
const account = () => (process.env.WHEREIWAS_ACCOUNT ? clip(process.env.WHEREIWAS_ACCOUNT, 60) : undefined);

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

/** Names (never values) of an object's own keys, sanitized and bounded. Used only in debug mode. */
function keyNames(obj) {
	if (!obj || typeof obj !== "object" || Array.isArray(obj)) return undefined;
	return Object.keys(obj)
		.filter(k => /^[A-Za-z0-9_.-]{1,40}$/.test(k))
		.sort()
		.slice(0, 40)
		.join(",");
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
	// A plugin copy yields to a project install: both would otherwise record every event twice.
	if (!VENDORED && existsSync(join(HOME, "bin", "whereiwas.mjs"))) return respond(response);
	if (!cfg.enabled) return respond(response);
	if (kind === "tool" && x.toolName && READ_ONLY.test(x.toolName)) return respond(response);

	// Rebuild AUTO.md (and any recovery) before logging the new start, so they describe the previous session.
	if (kind === "start") {
		const compacting = x.reason === "compact";
		writeAuto({ compacting });
		if (!compacting) refreshRecovered();
	}

	const marksEnd = kind === "start" || kind === "stop" || kind === "fail" || kind === "end";
	appendEvent(
		compact({
			ts: new Date().toISOString(),
			tool,
			event,
			kind,
			account: account(),
			session: x.session,
			transcript: x.transcript,
			name: x.toolName,
			file: x.file,
			command: cfg.logCommands && x.command ? clip(redact(x.command), 200) : undefined,
			prompt: cfg.logPrompts && x.prompt ? clip(redact(x.prompt), 400) : undefined,
			assistant: cfg.logAssistant && x.assistant ? clip(redact(x.assistant), 500) : undefined,
			reason: x.reason,
			head: marksEnd ? gitHead() : undefined,
			keys: cfg.debug ? keyNames(payload) : undefined,
			inputKeys: cfg.debug ? keyNames(payload.tool_input ?? payload.input) : undefined,
		}),
	);

	if (kind === "stop" || kind === "fail" || kind === "compact" || kind === "end") writeAuto();
	if (kind === "start") response = startResponse(tool, buildContext()) ?? response;
	respond(response);
}

function flagValue(args, name) {
	const i = args.indexOf(name);
	return i === -1 ? undefined : args[i + 1];
}

function recoverCommand(args) {
	const path = flagValue(args, "--file") ?? lastTranscript(readEvents(2000));
	if (!path) throw new Error("no transcript path is known yet. Pass --file <transcript.jsonl>");
	const text = recoverTranscript(path);
	if (!text) throw new Error(`nothing recoverable in ${path}`);
	writeFileSync(PATHS.recovered, text, PRIVATE_FILE);
	process.stdout.write(text);
}

function limitCommand(args) {
	const [tool] = args;
	if (!TOOLS.includes(tool)) throw new Error(`usage: limit <${TOOLS.join("|")}> [--account <label>] [--resets "<text>"]`);
	const resets = flagValue(args, "--resets");
	const acct = flagValue(args, "--account");
	appendEvent(
		compact({
			ts: new Date().toISOString(),
			tool,
			event: "manual-limit",
			kind: "fail",
			account: acct ? clip(acct, 60) : account(),
			reason: `rate_limit${resets ? `, resets ${clip(redact(resets), 40)}` : ""} (recorded manually)`,
			head: gitHead(),
		}),
	);
	writeAuto();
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
		case "doctor": {
			if (args.includes("--report")) {
				process.stdout.write(`${report()}\n`);
				break;
			}
			const r = doctor();
			process.stdout.write(`${r.text}\n`);
			process.exitCode = r.ok ? 0 : 1;
			break;
		}
		case "recover":
			recoverCommand(args);
			break;
		case "limit":
			limitCommand(args);
			break;
		case "note":
			if (!args.length) throw new Error('usage: note "<text>"');
			appendEvent({ ts: new Date().toISOString(), tool: "manual", kind: "note", account: account(), text: clip(redact(args.join(" ")), 500) });
			break;
		case "purge": {
			const removed = purge(args.includes("--all"));
			process.stdout.write(removed.length ? `Removed:\n${removed.map(p => `  ${p}`).join("\n")}\n` : "Nothing to remove.\n");
			break;
		}
		case "team":
			process.stdout.write(`${TEAM ? teamRoster() : "Team mode is off. Run `whereiwas init --team` in the project to turn it on."}\n`);
			break;
		default:
			process.stderr.write("usage: whereiwas.mjs hook <tool> <event> | status | doctor [--report] | recover [--file p] | limit <tool> | note <text> | purge [--all] | team\n");
			process.exitCode = 1;
	}
} catch (err) {
	if (cmd === "hook") {
		try {
			appendFileSync(PATHS.errors, `${new Date().toISOString()} ${cmd} ${err?.stack ?? err}\n`, PRIVATE_FILE);
		} catch {
			// Nothing left to try.
		}
		// A broken hook must never break the host tool.
		process.exitCode = 0;
	} else {
		process.stderr.write(`whereiwas: ${err.message}\n`);
		process.exitCode = 1;
	}
}
