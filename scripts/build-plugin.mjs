#!/usr/bin/env node
// Maintainer script (not published). Regenerates the plugin hook files from src/install.mjs.
//   node scripts/build-plugin.mjs                  write hooks/hooks.json and hooks/codex.json
//   node scripts/build-plugin.mjs --check          exit 1 if they are out of date
//   node scripts/build-plugin.mjs --gemini <dir>   build a standalone Gemini CLI extension into <dir>
import { buildGeminiExtension, pluginDrift, writePluginFiles } from "../src/plugin.mjs";

const args = process.argv.slice(2);
if (args[0] === "--check") {
	const drift = pluginDrift();
	process.stdout.write(drift.length ? `Out of date: ${drift.join(", ")}. Run: npm run build:plugin\n` : "Plugin hook files are up to date.\n");
	process.exitCode = drift.length ? 1 : 0;
} else if (args[0] === "--gemini") {
	if (!args[1]) throw new Error("usage: --gemini <dir>");
	process.stdout.write(`Built Gemini extension in ${buildGeminiExtension(args[1])}\n`);
} else {
	process.stdout.write(`Wrote: ${writePluginFiles().join(", ")}\n`);
}
