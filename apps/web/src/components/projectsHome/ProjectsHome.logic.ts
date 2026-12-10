import { PROJECT_CHAT_TAG, type EnvironmentId, type ServerProvider } from "@t3tools/contracts";

/** Agent apps that cannot be driven from here but connect to it over MCP. */
export const OUTSIDE_AGENT_APPS = ["Grok Bot", "Muse", "Claude Duet"] as const;

export type AgentReadiness = "ready" | "setup" | "off";

export function resolveAgentReadiness(
  provider: Pick<ServerProvider, "enabled" | "installed" | "status" | "auth">,
): AgentReadiness {
  if (!provider.enabled || provider.status === "disabled") return "off";
  if (
    !provider.installed ||
    provider.status === "error" ||
    provider.auth.status === "unauthenticated"
  ) {
    return "setup";
  }
  return "ready";
}

/** Ready agents first, then those that need setup; turned-off ones are left out. */
export function sortProjectAgents<
  T extends Pick<ServerProvider, "enabled" | "installed" | "status" | "auth">,
>(providers: ReadonlyArray<T>): T[] {
  const rank: Record<AgentReadiness, number> = { ready: 0, setup: 1, off: 2 };
  return providers
    .filter((provider) => resolveAgentReadiness(provider) !== "off")
    .toSorted((a, b) => rank[resolveAgentReadiness(a)] - rank[resolveAgentReadiness(b)]);
}

/** The project's live threads, newest activity first. */
export function selectProjectThreads<
  T extends {
    readonly environmentId: EnvironmentId;
    readonly projectId: string;
    readonly archivedAt: string | null;
    readonly updatedAt: string;
  },
>(
  memberProjectRefs: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly projectId: string;
  }>,
  threads: ReadonlyArray<T>,
): T[] {
  const members = new Set(memberProjectRefs.map((ref) => `${ref.environmentId}:${ref.projectId}`));
  return threads
    .filter(
      (thread) =>
        thread.archivedAt === null && members.has(`${thread.environmentId}:${thread.projectId}`),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/**
 * The project's chat (its newest one, if several), the worker threads its coordinator started,
 * and every other thread. Expects `threads` newest first, as `selectProjectThreads` returns them.
 */
export function splitProjectChat<
  T extends {
    readonly environmentId: EnvironmentId;
    readonly id: string;
    readonly lineage: { readonly parentThreadId: string | null };
    readonly source: { readonly tags?: ReadonlyArray<string> | undefined };
  },
>(threads: ReadonlyArray<T>): { chat: T | null; workers: T[]; others: T[] } {
  const chat = threads.find((thread) => thread.source.tags?.includes(PROJECT_CHAT_TAG)) ?? null;
  const isWorker = (thread: T) =>
    chat !== null &&
    thread.environmentId === chat.environmentId &&
    thread.lineage.parentThreadId === chat.id;
  return {
    chat,
    workers: threads.filter(isWorker),
    others: threads.filter((thread) => thread !== chat && !isWorker(thread)),
  };
}

export type ProjectThreadGroup = "needs-you" | "working" | "idle" | "resolved";

const NEEDS_YOU_LABELS = new Set(["Pending Approval", "Awaiting Input", "Guest Request"]);
const WORKING_LABELS = new Set(["Working", "Connecting", "Waiting"]);

/** Where a thread sits on the project page: resolved threads stay put until reopened. */
export function resolveProjectThreadGroup(input: {
  readonly statusLabel: string | null;
  readonly settledOverride: "settled" | "active" | null;
}): ProjectThreadGroup {
  if (input.statusLabel !== null && NEEDS_YOU_LABELS.has(input.statusLabel)) return "needs-you";
  if (input.statusLabel !== null && WORKING_LABELS.has(input.statusLabel)) return "working";
  return input.settledOverride === "settled" ? "resolved" : "idle";
}

/** One line under a thread's title saying where it stands, from what the shell already carries. */
export function describeProjectThread(input: {
  readonly statusLabel: string | null;
  readonly latestRunStatus: string | null;
  readonly lastError: string | null;
  readonly goalObjective: string | null;
  readonly model: string;
}): string {
  switch (input.statusLabel) {
    case "Pending Approval":
      return "Waiting for you to approve a step";
    case "Awaiting Input":
      return "Has a question for you";
    case "Guest Request":
      return "A guest sent a message for you to review";
    case "Connecting":
      return `Starting ${input.model}`;
    case "Waiting":
      return "Waiting on background work or another thread";
    case "Working":
      return input.goalObjective ?? `${input.model} is working`;
    case "Plan Ready":
      return "Has a plan ready for you to review";
  }
  if (input.latestRunStatus === "failed") {
    return input.lastError === null ? "Stopped with an error" : `Failed: ${input.lastError}`;
  }
  if (input.latestRunStatus === "interrupted" || input.latestRunStatus === "cancelled") {
    return "Stopped before it finished";
  }
  if (input.latestRunStatus === null) return "Not started yet";
  return input.goalObjective ?? `Finished its last turn on ${input.model}`;
}

export type ProjectFileSort = "name" | "edited";

/** Top-level entries for the Context list: folders first by name, or everything newest first. */
export function sortProjectFiles<
  T extends {
    readonly path: string;
    readonly kind: "file" | "directory";
    readonly modifiedAt?: string | undefined;
  },
>(entries: ReadonlyArray<T>, sort: ProjectFileSort): T[] {
  if (sort === "edited") {
    return entries.toSorted(
      (a, b) =>
        (b.modifiedAt ?? "").localeCompare(a.modifiedAt ?? "") || a.path.localeCompare(b.path),
    );
  }
  return entries.toSorted((a, b) =>
    a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === "directory" ? -1 : 1,
  );
}
