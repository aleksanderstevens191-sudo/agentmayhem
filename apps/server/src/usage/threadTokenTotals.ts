import {
  ProviderInstanceId,
  ThreadId,
  type ThreadTokenTotals,
  type ThreadTokenTotalsInput,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

// Bounds the reply: the client shows the heaviest threads, never every row.
const MAX_ENTRIES = 500;

interface TotalsRow {
  readonly thread_id: string;
  readonly provider_instance_id: string;
  readonly tokens: number;
}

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
    LIMIT ${MAX_ENTRIES}
  `.pipe(Effect.orDie);
  const readAt = DateTime.formatIso(yield* DateTime.now);
  return {
    readAt,
    entries: rows.map((row) => ({
      threadId: ThreadId.make(row.thread_id),
      providerInstanceId: ProviderInstanceId.make(row.provider_instance_id),
      tokens: Math.max(0, Math.round(Number(row.tokens))),
    })),
  } satisfies ThreadTokenTotals;
});
