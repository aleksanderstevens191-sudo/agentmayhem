import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import { deriveOrchestrationSteps } from "./OrchestrationSteps.logic";

type Projection = Parameters<typeof deriveOrchestrationSteps>[0];
const at = (iso: string) => DateTime.makeUnsafe(iso);

const message = (
  text: string,
  createdAt: string,
  extra: Partial<OrchestrationV2ThreadProjection["messages"][number]> = {},
) =>
  ({
    role: "user",
    createdBy: "user",
    creationSource: "web",
    text,
    createdAt: at(createdAt),
    ...extra,
  }) as OrchestrationV2ThreadProjection["messages"][number];

const projection = (overrides: Partial<Projection>): Projection =>
  ({
    messages: [],
    runs: [
      { id: "run-old", requestedAt: at("2026-12-11T00:00:00Z") },
      { id: "run-1", requestedAt: at("2026-12-11T01:00:00Z") },
      { id: "run-2", requestedAt: at("2026-12-11T01:10:00Z") },
    ],
    subagents: [],
    turnItems: [],
    ...overrides,
  }) as unknown as Projection;

describe("deriveOrchestrationSteps", () => {
  it("lists workers and pool asks since the user's latest message", () => {
    const steps = deriveOrchestrationSteps(
      projection({
        messages: [
          message("Old ask", "2026-12-11T00:00:00Z"),
          message("Research reels, then write a script", "2026-12-11T01:00:00Z"),
          message("<t3_agent_pool_reply>Muse answered your post `p1`.", "2026-12-11T01:09:00Z", {
            creationSource: "server",
          }),
        ],
        subagents: [
          { id: "old", origin: "app_owned", runId: "run-old", status: "completed", prompt: "x" },
          {
            id: "w1",
            origin: "app_owned",
            runId: "run-2",
            status: "running",
            title: null,
            prompt: "Write the reel script\nmore",
            providerInstanceId: "claude",
            model: "claude-opus-5-5",
            childThreadId: "child-1",
          },
          { id: "native", origin: "provider_native", runId: "run-2", status: "running" },
        ] as unknown as Projection["subagents"],
        turnItems: [
          {
            id: "t1",
            type: "dynamic_tool",
            runId: "run-1",
            toolName: "mcp__t3-code__agent_pool_post",
            input: { to: "Muse", text: "Browse Instagram reels" },
          },
          {
            id: "t2",
            type: "dynamic_tool",
            runId: "run-1",
            toolName: "agent_pool_post",
            input: { text: "Update for everyone" },
          },
          {
            id: "t3",
            type: "dynamic_tool",
            runId: "run-2",
            toolName: "agent_pool_post",
            input: { to: "Muse", text: "Now find trending audio" },
            output: { content: [{ type: "text", text: '{"id":"p2"}' }] },
          },
        ] as unknown as Projection["turnItems"],
      }),
    );
    expect(steps).toEqual([
      {
        kind: "worker",
        id: "w1",
        title: "Write the reel script",
        providerInstanceId: "claude",
        model: "claude-opus-5-5",
        status: "working",
        childThreadId: "child-1",
      },
      {
        kind: "agent",
        id: "t1",
        agent: "Muse",
        title: "Browse Instagram reels",
        status: "answered",
      },
      {
        kind: "agent",
        id: "t3",
        agent: "Muse",
        title: "Now find trending audio",
        status: "waiting",
      },
    ]);
  });

  it("starts over at the user's next message", () => {
    const steps = deriveOrchestrationSteps(
      projection({
        messages: [message("Next thing", "2026-12-11T02:00:00Z")],
        subagents: [
          { id: "w1", origin: "app_owned", runId: "run-2", status: "completed", prompt: "x" },
        ] as unknown as Projection["subagents"],
      }),
    );
    expect(steps).toEqual([]);
  });
});
