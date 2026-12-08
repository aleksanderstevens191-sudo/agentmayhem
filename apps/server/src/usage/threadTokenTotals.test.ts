import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

import * as Sqlite from "../persistence/Sqlite.ts";
import { readThreadTokenTotals } from "./threadTokenTotals.ts";

const seedThread = (
  threadId: string,
  closed: { readonly deletedAt?: string; readonly archivedAt?: string } = {},
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO orchestration_v2_projection_threads ${sql.insert({
      thread_id: threadId,
      project_id: "project",
      title: threadId,
      default_provider: "codex",
      runtime_mode: "full-access",
      interaction_mode: "default",
      created_at: "2026-12-01T00:00:00.000Z",
      updated_at: "2026-12-01T00:00:00.000Z",
      deleted_at: closed.deletedAt ?? null,
      archived_at: closed.archivedAt ?? null,
      payload_json: "{}",
    })}`;
  });

const seedProviderThread = (providerThreadId: string, threadId: string, instanceId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO orchestration_v2_projection_provider_threads ${sql.insert({
      provider_thread_id: providerThreadId,
      thread_id: threadId,
      provider: "codex",
      provider_instance_id: instanceId,
      status: "idle",
      updated_at: "2026-12-01T00:00:00.000Z",
      payload_json: "{}",
    })}`;
  });

let turnOrdinal = 0;
const seedTurn = (input: {
  readonly threadId: string;
  readonly providerThreadId: string;
  readonly completedAt: string;
  readonly usage: Record<string, unknown> | null;
}) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    turnOrdinal += 1;
    yield* sql`INSERT INTO orchestration_v2_projection_provider_turns ${sql.insert({
      provider_turn_id: `turn-${turnOrdinal}`,
      thread_id: input.threadId,
      provider_thread_id: input.providerThreadId,
      node_id: `node-${turnOrdinal}`,
      ordinal: turnOrdinal,
      status: "completed",
      completed_at: input.completedAt,
      payload_json: JSON.stringify(input.usage === null ? {} : { turnTokenUsage: input.usage }),
    })}`;
  });

const usage = (inputTokens: number, outputTokens: number, extra: Record<string, unknown> = {}) => ({
  usageScope: "main_agent",
  usageStatus: "complete",
  hasSubagents: false,
  inputTokens,
  outputTokens,
  ...extra,
});

it.effect(
  "sums each thread's turns per account within the window, listing open threads heaviest first",
  () =>
    Effect.gen(function* () {
      yield* seedThread("thread-a");
      yield* seedThread("thread-b");
      yield* seedThread("thread-deleted", { deletedAt: "2026-12-05T00:00:00.000Z" });
      yield* seedThread("thread-archived", { archivedAt: "2026-12-06T00:00:00.000Z" });
      yield* seedProviderThread("pt-a-personal", "thread-a", "codex");
      yield* seedProviderThread("pt-a-school", "thread-a", "codex_school");
      yield* seedProviderThread("pt-b", "thread-b", "claudeAgent");
      yield* seedProviderThread("pt-deleted", "thread-deleted", "codex");
      yield* seedProviderThread("pt-archived", "thread-archived", "codex");
      const recent = "2026-12-07T12:00:00.000Z";
      yield* seedTurn({
        threadId: "thread-a",
        providerThreadId: "pt-a-personal",
        completedAt: recent,
        usage: usage(100, 20, { otherUsage: { inputTokens: 5, outputTokens: 5 } }),
      });
      yield* seedTurn({
        threadId: "thread-a",
        providerThreadId: "pt-a-personal",
        completedAt: recent,
        usage: usage(10, 5),
      });
      // A local command's counters describe its output, not model work.
      yield* seedTurn({
        threadId: "thread-a",
        providerThreadId: "pt-a-personal",
        completedAt: recent,
        usage: usage(9_999, 0, { localCommand: true }),
      });
      yield* seedTurn({
        threadId: "thread-a",
        providerThreadId: "pt-a-school",
        completedAt: recent,
        usage: usage(40, 10),
      });
      yield* seedTurn({
        threadId: "thread-b",
        providerThreadId: "pt-b",
        completedAt: recent,
        usage: usage(1_000, 500),
      });
      // Outside the window, without usage, and on a deleted thread: all left out.
      yield* seedTurn({
        threadId: "thread-b",
        providerThreadId: "pt-b",
        completedAt: "2026-11-01T00:00:00.000Z",
        usage: usage(50_000, 0),
      });
      yield* seedTurn({
        threadId: "thread-b",
        providerThreadId: "pt-b",
        completedAt: recent,
        usage: null,
      });
      yield* seedTurn({
        threadId: "thread-deleted",
        providerThreadId: "pt-deleted",
        completedAt: recent,
        usage: usage(7_000, 0),
      });

      // Counts toward its account, but an archived thread can't be opened from the list.
      yield* seedTurn({
        threadId: "thread-archived",
        providerThreadId: "pt-archived",
        completedAt: recent,
        usage: usage(55, 0),
      });

      const totals = yield* readThreadTokenTotals({ sinceTime: "2026-12-01T00:00:00.000Z" });
      assert.deepStrictEqual(
        totals.entries.map((entry) => [entry.threadId, entry.providerInstanceId, entry.tokens]),
        [
          ["thread-b", "claudeAgent", 1_500],
          ["thread-a", "codex", 145],
          ["thread-a", "codex_school", 50],
        ],
      );
      assert.deepStrictEqual(
        totals.accountTotals.map((entry) => [entry.providerInstanceId, entry.tokens]),
        [
          ["claudeAgent", 1_500],
          ["codex", 200],
          ["codex_school", 50],
        ],
      );
    }).pipe(Effect.provide(Sqlite.layerMemory)),
);
