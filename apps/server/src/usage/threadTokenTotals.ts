import {
  ProviderInstanceId,
  ThreadId,
  type ThreadTokenTotals,
  type ThreadTokenTotalsInput,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Bounds the reply per account, so one busy account can't crowd another out of the list.
const MAX_THREADS_PER_ACCOUNT = 200;

interface TotalsRow {
  readonly thread_id: string;
  readonly provider_instance_id: string;
  readonly archived: number;
  readonly tokens: number;
}

const tokenCount = (value: number) => Math.max(0, Math.round(Number(value)));

/** Sums each thread's per-turn token totals by provider instance. Only Claude and Codex report them. */
export const readThreadTokenTotals = Effect.fn("Usage.readThreadTokenTotals")(function* (
  input: ThreadTokenTotalsInput,
) {
  const sql = yield* SqlClient.SqlClient;
  const since = input.sinceTime ?? null;
  const rows = yield* sql<TotalsRow>`
    SELECT
      turn.thread_id AS thread_id,
      provider_thread.provider_instance_id AS provider_instance_id,
      MAX(thread.archived_at IS NOT NULL) AS archived,
      SUM(
        COALESCE(json_extract(turn.payload_json, '$.turnTokenUsage.inputTokens'), 0)
        + COALESCE(json_extract(turn.payload_json, '$.turnTokenUsage.outputTokens'), 0)
        + COALESCE(json_extract(turn.payload_json, '$.turnTokenUsage.otherUsage.inputTokens'), 0)
        + COALESCE(json_extract(turn.payload_json, '$.turnTokenUsage.otherUsage.outputTokens'), 0)
      ) AS tokens
    FROM orchestration_v2_projection_provider_turns AS turn
    JOIN orchestration_v2_projection_provider_threads AS provider_thread
      ON provider_thread.provider_thread_id = turn.provider_thread_id
    JOIN orchestration_v2_projection_threads AS thread
      ON thread.thread_id = turn.thread_id
    WHERE thread.deleted_at IS NULL
      AND provider_thread.provider_instance_id IS NOT NULL
      AND json_extract(turn.payload_json, '$.turnTokenUsage') IS NOT NULL
      AND COALESCE(json_extract(turn.payload_json, '$.turnTokenUsage.localCommand'), 0) = 0
      AND (${since} IS NULL OR julianday(turn.completed_at) >= julianday(${since}))
    GROUP BY turn.thread_id, provider_thread.provider_instance_id
    HAVING tokens > 0
    ORDER BY tokens DESC
  `.pipe(Effect.orDie);
  const accountTotals = new Map<string, number>();
  const listed = new Map<string, number>();
  const entries: Array<ThreadTokenTotals["entries"][number]> = [];
  for (const row of rows) {
    const tokens = tokenCount(row.tokens);
    const instanceId = row.provider_instance_id;
    accountTotals.set(instanceId, (accountTotals.get(instanceId) ?? 0) + tokens);
    // Archived threads count toward the account but can't be opened from the list.
    if (row.archived || (listed.get(instanceId) ?? 0) >= MAX_THREADS_PER_ACCOUNT) continue;
    listed.set(instanceId, (listed.get(instanceId) ?? 0) + 1);
    entries.push({
      threadId: ThreadId.make(row.thread_id),
      providerInstanceId: ProviderInstanceId.make(instanceId),
      tokens,
    });
  }
  const readAt = DateTime.formatIso(yield* DateTime.now);
  return {
    readAt,
    accountTotals: [...accountTotals].map(([instanceId, tokens]) => ({
      providerInstanceId: ProviderInstanceId.make(instanceId),
      tokens,
    })),
    entries,
  } satisfies ThreadTokenTotals;
});
