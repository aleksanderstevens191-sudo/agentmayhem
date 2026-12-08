import { ProviderInstanceId, ThreadId } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { threadUsageRows } from "./threadUsage.logic";

const entry = (threadId: string, instanceId: string, tokens: number) => ({
  threadId: ThreadId.make(threadId),
  providerInstanceId: ProviderInstanceId.make(instanceId),
  tokens,
});

describe("threadUsageRows", () => {
  const totals = {
    readAt: "2026-12-08T00:00:00.000Z",
    // School has 200 more tokens in threads the list leaves out.
    accountTotals: [
      { providerInstanceId: ProviderInstanceId.make("codex"), tokens: 300 },
      { providerInstanceId: ProviderInstanceId.make("claudeAgent"), tokens: 500 },
      { providerInstanceId: ProviderInstanceId.make("school"), tokens: 400 },
    ],
    entries: [entry("a", "codex", 300), entry("b", "claudeAgent", 500), entry("a", "school", 200)],
  };

  it("adds up every account a thread used when no account is picked, over every account's total", () => {
    const { rows, totalTokens } = threadUsageRows(totals, null);
    expect(totalTokens).toBe(1_200);
    expect(rows.map((row) => [row.threadId, row.tokens, row.instanceIds])).toEqual([
      ["a", 500, ["codex", "school"]],
      ["b", 500, ["claudeAgent"]],
    ]);
  });

  it("keeps one account's threads, with shares of that account's whole total", () => {
    const { rows, totalTokens } = threadUsageRows(totals, ProviderInstanceId.make("school"));
    expect(totalTokens).toBe(400);
    expect(rows.map((row) => [row.threadId, row.share])).toEqual([["a", 0.5]]);
  });
});
