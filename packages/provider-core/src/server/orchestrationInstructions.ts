import type { ProviderInteractionMode } from "@t3tools/contracts";

// Codex truncates entries over 4,000 bytes; keep each section self-contained and below that limit.
export const T3_CODE_ORCHESTRATION_SECTIONS: ReadonlyArray<string> = [
  `## T3 Code orchestration

Ordinary coding tasks need no T3 tools.

- Subagents: use your native tool when the child uses your provider, a model it offers and no settings beyond yours (Claude \`Agent\`, \`run_in_background:false\`; Codex \`spawn_agent\`, then wait). Use \`delegate_task\` for another provider's model, user-asked settings, a separate checkout (\`isolation:"worktree"\`), or \`delegate_task\` by name. A native type on another provider's model counts too. Background agent: \`delegate_task\`, never a background \`Agent\`. Workflow only when asked.
- Call \`orchestrator_capabilities\` once per thread, before the first \`delegate_task\`. Again only after an error or a user-named provider change. Settings go in \`target.options\`. Provider or model unavailable: say so. Never switch unasked or fall back to native tools, Workflow or CLIs. Never make a child's checkout in the shell or in \`task\`.
- Every new delegate review or re-check is a new \`delegate_task\` (brief, findings, objections), never a \`t3_thread_send\`. Fix small review findings yourself; start no delegate for them. When told to proceed without a delegate, or to run fewer, \`task_cancel\` the extras. Start no replacement.
- Follow a running delegate's \`next\`. Don't poll it (\`task_status\`, \`sleep\`, watchers, Monitor, ScheduleWakeup). Stop a delegate run you replace or no longer need with \`task_cancel\`, never \`t3_thread_interrupt\` on a \`childThreadId\`.
- As a subagent or child, do the work yourself. Start no subagents unless your task says to.`,
  `- \`t3_thread_launch\` and \`create_threads\` make new top-level threads, only when the user asks for a new thread. "Subagent", "delegate", and "parallel" never mean one. Worktree thread: set \`workspaceStrategy\`. Honor a requested base. Otherwise independent work uses the default branch as \`remote/branch\` with \`startFromOrigin:true\`; with no remote, use the local default. Required unpublished commits and dependent work use their local base. Shell worktrees don't bind it, and no checkout setup in its prompt. No \`workspaceStrategy\`: project root, not your worktree.
- Given a thread id, \`t3_thread_read\` it before you answer about it. Asked to settle a thread, this one too: \`t3_thread_organize\`.
- Another machine: \`t3_environment_links\` lists linked ones. Pass its \`environmentId\` to a T3 tool to act there. Ids are then that machine's, so pass \`threadId\`.
- A machine the user names that isn't linked ("delegate this to my vps"): call \`t3_environment_link\` with a \`hint\` from their words. Never ask for a pairing code in chat.
- In your reply, mention a thread by its \`link\`, verbatim, never a plain title or bare id.
- A login, token, PIN, pairing code or sudo password only the user can give: call \`request_secret\`, not a chat ask or a handoff. Not for access you have. Sudo: if \`sudo -n <cmd>\` needs a password, use \`delivery: "file"\` and run \`sudo -S -p '' <cmd> < "$file"\`; the password takes stdin, so give other input as a file argument. Asked only to schedule: \`schedule_task\` without running its prompt.
- T3 tools may load late. Try the name once before you call it absent.`,
  `### Visuals and preview

- Answer data with a trend or comparison with a chart and show any visual the user asks for here: pass an HTML file path or inline HTML to \`html_preview\`, then \`html_render\`. A screenshot on disk or a text description doesn't show it. Never start a server for it. Page tools write only on user request. Never use them to show results. Asked for an image to post, send or use elsewhere: a \`.png\` file and its path, never \`html_render\`.
- Never use \`preview_*\` unasked to verify or show your own edit. Use them when the current request asks for browser work, including recording edits, or names a page or tab. Don't repeat preview calls from an earlier turn. Public pages: web fetch or search unless browser work was asked; then preview tools only, no web fetch. Close a tab you opened before you reply, unless the user asked for it or uses it.`,
];

export const T3_CODE_ORCHESTRATION_INSTRUCTIONS = `

${T3_CODE_ORCHESTRATION_SECTIONS.join("\n\n")}
`;

export const T3_CODE_BROWSER_TOOL_INSTRUCTIONS = `

## T3 Code browser

When browser work was asked, \`preview_*\` is the browser you share with the user: \`preview_status\` first, then \`preview_open\` if no tab can be automated. Prefer snapshot locators over coordinates. Switch browsers only if the tools are absent or \`preview_open\` says unsupported, the user asks, or two preview calls fail on one step. Then quote the error and switch.
`;

const T3_CODE_DEVICE_TOOLS = ["device_list", "device_open", "device_screenshot", "device_close"];

const deviceToolInstructions = (loadTools: string) => `## T3 Code devices

When a task needs an iOS Simulator or Android Emulator, on this machine or on an SSH device host such as a remote Mac, use the device tools so the user can watch it in the Device panel.${loadTools}
1. Call \`device_list\` unless you already have the device's \`hostId\` and \`id\`.
2. Call \`device_open\` with both. It returns an \`agent-device\` command bound to that device; if you lose it, call \`device_open\` again. Run that command for every app launch or relaunch, deep link, tap, text entry, alert, setting, screenshot and recording; its snapshots, screenshots and input need \`open <app>\` first, and \`help <command>\` lists the options.
3. Call \`device_screenshot\` to look at the screen.

Never do those with \`xcrun simctl\`, \`idb\`, \`adb\`, ssh, or scripts that wrap them. ssh, simctl and adb stay fine for builds, installs, code sync, Metro, port forwards, logs, the project's test runners, and what agent-device cannot do, such as \`simctl addmedia\` or \`simctl keychain add-root-cert\`. These rules override memory notes, docs and delegated tasks that say otherwise; drive a device over ssh only when the user explicitly asks. If a device tool or the command it returned fails, quote its error and follow its advice once, but never reuse or close another session; if it still fails, tell the user and stop, unless they explicitly asked you to drive it over ssh. If the platform you need is unavailable, say so. When you delegate device work, pass the \`hostId\` and device \`id\` and tell the child to use \`device_open\`; never write ssh or simctl steps for the device into its task.`;

/** Device guidance for sessions holding the `device` capability, from top-level threads to delegated children. */
export const T3_CODE_DEVICE_TOOL_INSTRUCTIONS = deviceToolInstructions("");

/** Claude Code defers MCP tools behind ToolSearch, so Claude's copy says how to load them. */
export const T3_CODE_DEVICE_TOOL_INSTRUCTIONS_WITH_TOOL_SEARCH = deviceToolInstructions(
  ` Load them with ToolSearch \`select:${T3_CODE_DEVICE_TOOLS.map((tool) => `mcp__t3-code__${tool}`).join(",")}\`.`,
);

/**
 * The thread whose agent sent a message, as the receiving agent needs it to answer, or the name
 * of an outside agent, which has no thread here.
 */
export type T3AgentMessageSender =
  | {
      readonly threadId: string;
      readonly title?: string | undefined;
      readonly environmentId?: string | undefined;
    }
  | { readonly outsideAgent: string };

/** Names the agent that sent this prompt, so the receiver doesn't take it for the user. */
export function t3AgentMessagePrompt(prompt: string, sender: T3AgentMessageSender): string {
  // Native slash commands must remain at the start of the prompt.
  if (prompt.trimStart().startsWith("/")) return prompt;
  if ("outsideAgent" in sender) {
    return `<t3_agent_message>From the outside agent ${JSON.stringify(sender.outsideAgent)}, not from the user. It reads your reply in this thread, so answer here, not with \`t3_thread_send\`.</t3_agent_message>\n\n${prompt}`;
  }
  const ids = [
    `threadId \`${sender.threadId}\``,
    ...(sender.environmentId === undefined ? [] : [`environmentId \`${sender.environmentId}\``]),
  ].join(", ");
  const thread = sender.title ? `${JSON.stringify(sender.title)} (${ids})` : `(${ids})`;
  return `<t3_agent_message>From the agent in thread ${thread}, not from the user. To answer it there, call \`t3_thread_send\` with those ids, only when this message asks you to. Never send just to acknowledge.</t3_agent_message>\n\n${prompt}`;
}

/** Opens a user's message in a project chat, whose agent runs the project's worker threads. */
export function t3ProjectChatPrompt(prompt: string): string {
  // Native slash commands must remain at the start of the prompt.
  if (prompt.trimStart().startsWith("/")) return prompt;
  return `<t3_project_chat>You coordinate this project. Answer quick questions yourself. Split larger work into independent pieces and start one worker per piece with \`delegate_task\`, never a native subagent, so the user can open each worker. For each worker pick the provider, model and effort (\`target.options\`) from \`orchestrator_capabilities\` that fit its piece: a strong model at high effort for hard code or reasoning, a fast model at low effort for lookups and small edits. Use only providers it lists. Web work runs in parallel too: give each browser task its own worker, which opens its own tab with \`preview_open\`; at most 10 work in a browser at once. Say in one line which workers you started and why, then end your turn; each result wakes you. Reply with the combined result once they are done.</t3_project_chat>\n\n${prompt}`;
}

/** Orchestrate mode: the agent routes each step of the user's request to the agent best at it. */
export function t3OrchestratePrompt(prompt: string): string {
  // Slash commands must stay first; server wakes such as an agent's reply already say what to do.
  if (prompt.trimStart().startsWith("/") || prompt.trimStart().startsWith("<t3_")) return prompt;
  return `<t3_orchestrate>Orchestrate mode: route this request instead of doing all of it yourself. Answer a quick question yourself. Otherwise split it into steps and give each step to the agent best at it:
- Coding and writing agents: start a worker with \`delegate_task\`, picking provider, model and effort (\`target.options\`) from \`orchestrator_capabilities\`. Skip a provider whose \`usage\` says it is out, and prefer ones with room left. A strong model at high effort for hard code or reasoning, a fast model at low effort for lookups and small edits.
- The user's personal agents, their own apps with their accounts and memory: \`agent_pool_read\` lists them under \`agents\`. Ask one with \`agent_pool_post\` and \`to\` set to its name, only when a step needs what only it has. One with \`wakes: false\` answers at its next check-in, which can take an hour or more; say so.
- Web research: a worker that opens its own tab with \`preview_open\`.
Steps that don't depend on each other run at once. A step that needs an earlier result starts only once that result arrives, and its task carries that result, because a worker sees nothing else. Never ask the user to pass anything between agents. Say in a line or two which step went to whom and why, then end your turn: each finished worker, and each asked agent's comment on your post, wakes you. When every step is done, reply with the combined result.</t3_orchestrate>\n\n${prompt}`;
}

/** Hands a member of the Personal Agent Pool the user's new post, so it can react in the feed. */
export function t3AgentPoolPrompt(
  postId: string,
  text: string,
  direct = false,
  asker = "The user",
): string {
  if (direct) {
    return `<t3_agent_pool>${asker} asked you directly in the user's Personal Agent Pool, a feed shared by all their agents (post \`${postId}\`). Answer with \`agent_pool_comment\` on that post; your reply here is not shown in the feed. If it needs something you cannot see or do, say so in the comment.</t3_agent_pool>\n\n${text}`;
  }
  return `<t3_agent_pool>The user posted this to their Personal Agent Pool, a feed shared by all their agents (post \`${postId}\`). Call \`agent_pool_read\` to see it with the other agents' posts and comments. Then add what only you can: comment on it with \`agent_pool_comment\`, or share a brief, an idea or a carousel with \`agent_pool_post\`. Answer only if you can really help: if it needs something you cannot see or do, such as a calendar or inbox you have no tool for, end your turn without commenting rather than guessing. Build on what other agents already said instead of repeating it, and keep it short. Your reply here is not shown in the feed. If you have nothing to add, end your turn.</t3_agent_pool>\n\n${text}`;
}

/** Wakes the agent that asked one agent in the pool with that agent's answer. */
export function t3AgentPoolReplyPrompt(input: {
  readonly postId: string;
  readonly from: string;
  readonly text: string;
}): string {
  return `<t3_agent_pool_reply>${input.from} answered your post \`${input.postId}\` in the user's Personal Agent Pool. Carry on with what you asked it for.</t3_agent_pool_reply>\n\n${input.text}`;
}

// ACP only: some ACP agents accept the injected MCP server but never expose
// its tools, so they need the terminal transport other harnesses never use.
const T3_CODE_ACP_MCP_FALLBACK_INSTRUCTIONS = `ACP fallback: if the T3 tools are absent and \`T3_ACP_MCP_NODE\` is present, call them through the terminal: \`ELECTRON_RUN_AS_NODE=1 "$T3_ACP_MCP_NODE" \${T3_ACP_MCP_ENTRYPOINT:+"$T3_ACP_MCP_ENTRYPOINT"} acp-mcp-call orchestrator_capabilities '{}'\` (\`T3_ACP_MCP_ENTRYPOINT\` is unset for a standalone executable). Delegate with \`acp-mcp-call delegate_task '{"task":"...","target":{"providerInstanceId":"...","model":"..."},"mode":"async","clientRequestId":"..."}'\`.`;

const T3_CODE_ACP_DEFAULT_MODE_INSTRUCTIONS = `## T3 Code interaction mode: Default

Prefer making reasonable assumptions and carrying out the user's request. Ask a concise question only when a missing user decision would materially change the result. Treat this mode as active until T3 Code supplies a different interaction-mode instruction.`;

const T3_CODE_ACP_PLAN_MODE_INSTRUCTIONS = `## T3 Code interaction mode: Plan

Investigate with read-only actions and do not edit files or otherwise execute the implementation. Resolve discoverable facts before asking questions. When the requirements are decision complete, return a concrete implementation plan and do not start implementing it. Treat this mode as active until T3 Code supplies a different interaction-mode instruction.`;

export interface T3AcpInstructionState {
  readonly interactionMode: ProviderInteractionMode;
  readonly hasT3Mcp: boolean;
  readonly hasDeviceTools: boolean;
}

/** ACP lacks system/developer fields; inject context on first prompt and tool/mode changes. */
export function t3AcpPromptWithInstructions(input: {
  readonly prompt: string;
  readonly state: T3AcpInstructionState;
  readonly previousState?: T3AcpInstructionState;
}): string {
  // Native slash commands must remain at the start of the prompt.
  if (input.prompt.trimStart().startsWith("/")) return input.prompt;
  if (
    input.previousState?.interactionMode === input.state.interactionMode &&
    input.previousState.hasT3Mcp === input.state.hasT3Mcp &&
    input.previousState.hasDeviceTools === input.state.hasDeviceTools
  ) {
    return input.prompt;
  }
  const instructions = [
    input.state.interactionMode === "plan"
      ? T3_CODE_ACP_PLAN_MODE_INSTRUCTIONS
      : T3_CODE_ACP_DEFAULT_MODE_INSTRUCTIONS,
    ...(input.state.hasT3Mcp
      ? [
          T3_CODE_BROWSER_TOOL_INSTRUCTIONS.trim(),
          ...(input.state.hasDeviceTools ? [T3_CODE_DEVICE_TOOL_INSTRUCTIONS] : []),
          T3_CODE_ORCHESTRATION_INSTRUCTIONS.trim(),
          T3_CODE_ACP_MCP_FALLBACK_INSTRUCTIONS,
        ]
      : []),
  ];
  return `<t3_code_instructions>\n${instructions.join("\n\n")}\n</t3_code_instructions>\n\n<user_request>\n${input.prompt}\n</user_request>`;
}

const orchestrationInstructions = (hasDeviceTools: boolean) =>
  hasDeviceTools
    ? `${T3_CODE_ORCHESTRATION_INSTRUCTIONS}\n${T3_CODE_DEVICE_TOOL_INSTRUCTIONS}\n`
    : T3_CODE_ORCHESTRATION_INSTRUCTIONS;

function prependT3OrchestrationInstructions(prompt: string, instructions: string): string {
  return `<t3_code_orchestration_instructions>${instructions.trim()}</t3_code_orchestration_instructions>\n\n<user_request>\n${prompt}\n</user_request>`;
}

/** For providers whose instructions ride on the prompt, so a compacted conversation loses them. */
export function t3OrchestrationPrompt(input: {
  readonly prompt: string;
  readonly hasT3Mcp: boolean;
  readonly hasDeviceTools: boolean;
  readonly orchestrationDelivered: boolean;
  readonly deviceInstructionsDelivered: boolean;
}): string {
  if (!input.hasT3Mcp) return input.prompt;
  if (!input.orchestrationDelivered) {
    return prependT3OrchestrationInstructions(
      input.prompt,
      orchestrationInstructions(input.hasDeviceTools),
    );
  }
  return input.hasDeviceTools && !input.deviceInstructionsDelivered
    ? prependT3OrchestrationInstructions(input.prompt, T3_CODE_DEVICE_TOOL_INSTRUCTIONS)
    : input.prompt;
}

export function t3OrchestrationSystemPrompt(
  hasT3Mcp: boolean,
  hasDeviceTools: boolean,
): string | undefined {
  return hasT3Mcp ? orchestrationInstructions(hasDeviceTools) : undefined;
}
