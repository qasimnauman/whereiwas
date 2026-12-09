// Per-tool knowledge: which hook event means what, and how to answer it.
// Everything else (storage, snapshot building) is tool-agnostic and lives in store.mjs.

const CLAUDE_LIKE = {
	SessionStart: "start",
	UserPromptSubmit: "prompt",
	PostToolUse: "tool",
	Stop: "stop",
	StopFailure: "fail",
	PreCompact: "compact",
	SessionEnd: "end",
};

const KINDS = {
	claude: CLAUDE_LIKE,
	codex: CLAUDE_LIKE,
	gemini: {
		SessionStart: "start",
		BeforeAgent: "prompt",
		AfterTool: "tool",
		AfterAgent: "stop",
		PreCompress: "compact",
		SessionEnd: "end",
	},
	cursor: {
		sessionStart: "start",
		beforeSubmitPrompt: "prompt",
		afterFileEdit: "tool",
		afterShellExecution: "tool",
		stop: "stop",
		preCompact: "compact",
		sessionEnd: "end",
	},
	omp: {
		session_start: "start",
		before_agent_start: "prompt",
		tool_result: "tool",
		agent_end: "stop",
		session_before_compact: "compact",
		session_shutdown: "end",
	},
};

export const TOOLS = Object.keys(KINDS);

/** Normalized event kind, or undefined for events we do not track. */
export function kindOf(tool, event) {
	return KINDS[tool]?.[event];
}

const str = v => (typeof v === "string" && v ? v : null);

/** Pull the fields we keep out of any tool's payload. Unknown shapes yield nulls. */
export function extract(p, event) {
	const input = (p.tool_input && typeof p.tool_input === "object" ? p.tool_input : null) ?? (p.input && typeof p.input === "object" ? p.input : {});
	// Claude Code's StopFailure sends a typed `error` (rate_limit, billing_error, ...) and optional `error_details`.
	const error = str(p.error) ?? str(p.error_type);
	return {
		session: str(p.session_id) ?? str(p.conversation_id) ?? str(p.sessionId),
		transcript: str(p.transcript_path),
		prompt: str(p.prompt) ?? str(p.text),
		// The model's own final words for the turn: Claude/Codex `Stop`, Gemini `AfterAgent`.
		assistant: str(p.last_assistant_message) ?? str(p.prompt_response),
		toolName: str(p.tool_name) ?? str(p.toolName) ?? (event === "afterFileEdit" ? "edit" : event === "afterShellExecution" ? "shell" : null),
		file: str(input.file_path) ?? str(input.path) ?? str(p.file_path) ?? str(p.path),
		command: str(input.command) ?? str(p.command),
		reason: error ? [error, str(p.error_details)].filter(Boolean).join(": ") : (str(p.source) ?? str(p.reason)),
	};
}

/** Response that injects `context` at session start, or null when the tool has no such channel. */
export function startResponse(tool, context) {
	switch (tool) {
		case "claude":
		case "codex":
		case "gemini":
			return { hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context } };
		case "cursor":
			return { additional_context: context };
		default:
			return null;
	}
}

/** Response for every other event. Cursor wants JSON back; the rest accept silence. */
export function defaultResponse(tool, event) {
	if (tool !== "cursor") return null;
	return event === "beforeSubmitPrompt" ? { continue: true } : {};
}
