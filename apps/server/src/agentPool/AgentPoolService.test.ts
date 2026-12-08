import {
  AGENT_POOL_TAG,
  AgentPoolPostId,
  type OrchestrationV2ThreadShell,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as TestClock from "effect/testing/TestClock";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as SqlitePersistence from "../persistence/Sqlite.ts";
import * as AgentPool from "./AgentPoolService.ts";

const sent: Array<{ readonly threadId: string; readonly text: string }> = [];

const shell = (id: string, tags: ReadonlyArray<string>, archived = false) =>
  ({
    id: ThreadId.make(id),
    projectId: ProjectId.make("project:a"),
    title: id,
    tags,
    archivedAt: archived ? "2026-01-01T00:00:00.000Z" : null,
    deletedAt: null,
    modelSelection: { instanceId: "stand-in", model: "stand-in-chat" },
  }) as unknown as OrchestrationV2ThreadShell;

const layer = it.layer(
  AgentPool.layer.pipe(
    Layer.provide(
      Layer.mock(ThreadManagementService.ThreadManagementService)({
        listProjectThreads: () =>
          Effect.succeed([
            shell("thread:member", [AGENT_POOL_TAG]),
            shell("thread:archived-member", [AGENT_POOL_TAG], true),
            shell("thread:other", []),
          ]),
        sendToThread: (input) => {
          sent.push({ threadId: input.threadId, text: input.text });
          return Effect.succeed({} as ThreadManagementService.ThreadManagementSendResult);
        },
      }),
    ),
    Layer.provide(SecureRandom.layerWebCrypto),
    Layer.provideMerge(SqlitePersistence.layerMemory),
  ),
);

const agent = (name: string) => ({ kind: "agent", name, threadId: null, model: null }) as const;

layer("AgentPoolService", (it) => {
  it.effect("keeps comments under their post and saves single carousel slides", () =>
    Effect.gen(function* () {
      const pool = yield* AgentPool.AgentPoolService;
      const post = yield* pool.post({
        author: agent("Grok Bot"),
        text: "Three hooks",
        slides: [{ body: "one" }, { body: "two" }, { body: "three" }],
      });
      yield* pool.comment({ author: agent("Claude"), postId: post.id, text: "Lead with two" });
      yield* pool.setSaved({ postId: post.id, saved: true, slideIndex: 2 });
      yield* pool.setSaved({ postId: post.id, saved: true, slideIndex: 0 });
      yield* pool.setSaved({ postId: post.id, saved: false, slideIndex: 2 });

      const [read] = yield* pool.read({ limit: 10 });
      assert.deepStrictEqual(
        read?.comments.map((comment) => [comment.author.name, comment.text]),
        [["Claude", "Lead with two"]],
      );
      assert.deepStrictEqual(read?.savedSlides, [0]);
      assert.isFalse(read?.saved);

      const missing = yield* pool
        .comment({ author: agent("Claude"), postId: AgentPoolPostId.make("nope"), text: "hi" })
        .pipe(Effect.flip);
      assert.include(missing.message, "nope");

      yield* TestClock.adjust("1 minute");
      const newer = yield* pool.post({ author: agent("Claude"), text: "Newer" });
      assert.deepStrictEqual(
        (yield* pool.read({ limit: 1, withSaved: true })).map((entry) => entry.id),
        [newer.id, post.id],
      );

      yield* pool.deletePost(post.id);
      yield* pool.deletePost(newer.id);
      assert.lengthOf(yield* pool.read({ limit: 10 }), 0);
    }),
  );

  it.effect("sends the user's post only to live pool members", () =>
    Effect.gen(function* () {
      const pool = yield* AgentPool.AgentPoolService;
      sent.length = 0;
      const quiet = yield* pool.userPost({ text: "Just noting", notifyAgents: false });
      assert.strictEqual(quiet.notified, 0);
      const { post, notified } = yield* pool.userPost({ text: "Ideas?", notifyAgents: true });
      assert.strictEqual(notified, 1);
      assert.deepStrictEqual(
        sent.map((message) => message.threadId),
        ["thread:member"],
      );
      assert.isTrue(sent[0]!.text.startsWith("<t3_agent_pool>"));
      assert.include(sent[0]!.text, post.id);
      assert.isTrue(sent[0]!.text.endsWith("\n\nIdeas?"));
      assert.strictEqual(post.author.kind, "user");
    }),
  );
});
