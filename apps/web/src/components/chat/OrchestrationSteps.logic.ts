import type { ThreadStructure } from "@t3tools/client-runtime/state/shell";
import type {
  OrchestrationV2Subagent,
  ProviderInstanceId,
  RunId,
  ThreadId,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

export type OrchestrationStep =
  | {
      readonly kind: "worker";
      readonly id: string;
      readonly title: string;
      readonly providerInstanceId: ProviderInstanceId;
      readonly model: string | null;
      readonly status: "queued" | "working" | "done" | "failed" | "stopped";
      readonly childThreadId: ThreadId | null;
    }
  | {
      readonly kind: "agent";
      readonly id: string;
      readonly agent: string;
      readonly title: string;
      readonly status: "waiting" | "answered";
    };

const WORKER_STATUS: Record<
  OrchestrationV2Subagent["status"],
  Extract<OrchestrationStep, { kind: "worker" }>["status"]
> = {
  idle: "queued",
  pending: "queued",
  running: "working",
  waiting: "working",
  completed: "done",
  failed: "failed",
  cancelled: "stopped",
  interrupted: "stopped",
};

const REPLY_PREFIX = "<t3_agent_pool_reply>";

const firstLine = (text: string) => text.trim().split("\n")[0]?.trim() ?? "";

/**
 * The steps the agent handed out since the user's latest message: delegated workers, and
 * agents it asked in the Agent Pool, which count as answered once their reply wakes the thread.
 */
export function deriveOrchestrationSteps(
  projection: Pick<ThreadStructure, "messages" | "runs" | "subagents" | "turnItems">,
): ReadonlyArray<OrchestrationStep> {
  // Server wakes (pool replies, finished workers) are not the user's own messages.
  const ask = projection.messages.findLast(
    (message) =>
      message.role === "user" &&
      message.createdBy === "user" &&
      message.creationSource !== "server" &&
      message.delegatedCompletion === undefined &&
      !message.text.trimStart().startsWith("<t3_"),
  );
  if (ask === undefined) return [];
  const since = DateTime.toEpochMillis(ask.createdAt);
  const runIds = new Set(
    projection.runs
      .filter((run) => DateTime.toEpochMillis(run.requestedAt) >= since)
      .map((run) => run.id),
  );
  const inScope = (runId: RunId | null) => runId !== null && runIds.has(runId);

  const replies = projection.messages
    .filter((message) => message.text.startsWith(REPLY_PREFIX))
    .map((message) => message.text.slice(REPLY_PREFIX.length).toLowerCase());

  const steps: OrchestrationStep[] = [];
  for (const subagent of projection.subagents) {
    if (subagent.origin !== "app_owned" || !inScope(subagent.runId)) continue;
    steps.push({
      kind: "worker",
      id: subagent.id,
      title: subagent.title ?? firstLine(subagent.prompt),
      providerInstanceId: subagent.providerInstanceId,
      model: subagent.modelSelection?.model ?? subagent.model,
      status: WORKER_STATUS[subagent.status],
      childThreadId: subagent.childThreadId,
    });
  }
  for (const item of projection.turnItems) {
    if (item.type !== "dynamic_tool" || !inScope(item.runId)) continue;
    if (!item.toolName?.endsWith("agent_pool_post")) continue;
    const input = item.input as { readonly to?: unknown; readonly text?: unknown } | null;
    if (typeof input?.to !== "string" || input.to.trim() === "") continue;
    const agent = input.to.trim();
    steps.push({
      kind: "agent",
      id: item.id,
      agent,
      title: typeof input.text === "string" ? firstLine(input.text) : "",
      status: replies.some((reply) => reply.startsWith(`${agent.toLowerCase()} answered`))
        ? "answered"
        : "waiting",
    });
  }
  return steps;
}
