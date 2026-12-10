import { EnvironmentId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import {
  resolveAgentReadiness,
  resolveProjectThreadGroup,
  selectProjectThreads,
  sortProjectAgents,
  splitProjectChat,
} from "./ProjectsHome.logic";

const env = EnvironmentId.make("env-1");
const other = EnvironmentId.make("env-2");

const provider = (
  name: string,
  overrides: Partial<Parameters<typeof resolveAgentReadiness>[0]> = {},
) => ({
  name,
  enabled: true,
  installed: true,
  status: "ready" as const,
  auth: { status: "authenticated" as const },
  ...overrides,
});

describe("resolveAgentReadiness", () => {
  it.each([
    ["ready", provider("a"), "ready"],
    ["turned off", provider("a", { enabled: false }), "off"],
    ["not installed", provider("a", { installed: false }), "setup"],
    ["signed out", provider("a", { auth: { status: "unauthenticated" } }), "setup"],
    ["failed probe", provider("a", { status: "error" }), "setup"],
  ])("%s", (_label, input, expected) => {
    expect(resolveAgentReadiness(input)).toBe(expected);
  });
});

describe("sortProjectAgents", () => {
  it("lists ready agents before ones needing setup and drops turned-off ones", () => {
    const sorted = sortProjectAgents([
      provider("codex", { status: "error" }),
      provider("off", { enabled: false }),
      provider("claude"),
    ]);
    expect(sorted.map((p) => p.name)).toEqual(["claude", "codex"]);
  });
});

describe("selectProjectThreads", () => {
  it("keeps the project's unarchived threads, newest first", () => {
    const thread = (
      id: string,
      projectId: string,
      updatedAt: string,
      archivedAt: string | null = null,
    ) => ({
      id,
      environmentId: env,
      projectId,
      updatedAt,
      archivedAt,
    });
    const threads = [
      thread("old", "p1", "2026-11-01T00:00:00.000Z"),
      thread("archived", "p1", "2026-11-03T00:00:00.000Z", "2026-11-04T00:00:00.000Z"),
      thread("elsewhere", "p2", "2026-11-05T00:00:00.000Z"),
      thread("new", "p1", "2026-11-02T00:00:00.000Z"),
      { ...thread("other-env", "p1", "2026-11-06T00:00:00.000Z"), environmentId: other },
    ];
    expect(
      selectProjectThreads([{ environmentId: env, projectId: "p1" }], threads).map((t) => t.id),
    ).toEqual(["new", "old"]);
  });
});

describe("splitProjectChat", () => {
  it("separates the newest tagged chat and its workers from other threads", () => {
    const thread = (id: string, tags: string[] = [], parentThreadId: string | null = null) => ({
      id,
      environmentId: env,
      lineage: { parentThreadId },
      source: { tags },
    });
    const chat = thread("chat", ["project-chat"]);
    const olderChat = thread("old-chat", ["project-chat"]);
    const worker = thread("worker", [], "chat");
    const sameIdElsewhere = { ...thread("elsewhere", [], "chat"), environmentId: other };
    const plain = thread("plain");

    const split = splitProjectChat([chat, worker, sameIdElsewhere, plain, olderChat]);

    expect(split.chat?.id).toBe("chat");
    expect(split.workers.map((t) => t.id)).toEqual(["worker"]);
    expect(split.others.map((t) => t.id)).toEqual(["elsewhere", "plain", "old-chat"]);
  });

  it("finds no chat in a project without one", () => {
    const split = splitProjectChat([
      { id: "a", environmentId: env, lineage: { parentThreadId: null }, source: {} },
    ]);
    expect(split).toMatchObject({ chat: null, workers: [] });
    expect(split.others).toHaveLength(1);
  });
});

describe("resolveProjectThreadGroup", () => {
  it.each([
    ["asks for approval", "Pending Approval", null, "needs-you"],
    ["asks even when resolved", "Awaiting Input", "settled", "needs-you"],
    ["works", "Working", null, "working"],
    ["waits on other work", "Waiting", "active", "working"],
    ["finished", "Completed", null, "idle"],
    ["has no status", null, "active", "idle"],
    ["was resolved", null, "settled", "resolved"],
    ["failed after being resolved", "Failed", "settled", "resolved"],
  ] as const)("puts a thread that %s in its group", (_, statusLabel, settledOverride, group) => {
    expect(resolveProjectThreadGroup({ statusLabel, settledOverride })).toBe(group);
  });
});
