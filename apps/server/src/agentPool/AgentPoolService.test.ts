import {
  AGENT_POOL_TAG,
  AgentPoolPostId,
  type AuthClientSession,
  type OrchestrationV2ThreadShell,
  ProjectId,
  ThreadId,
} from "@t3tools/contracts";
import { assert, it } from "@effect/vitest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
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

const session = (
  subject: string,
  label: string | undefined,
  issuedAt: string,
  lastConnectedAt: string | null = null,
) =>
  ({
    subject,
    client: label === undefined ? { deviceType: "bot" } : { label, deviceType: "bot" },
    issuedAt: DateTime.makeUnsafe(issuedAt),
    lastConnectedAt: lastConnectedAt === null ? null : DateTime.makeUnsafe(lastConnectedAt),
  }) as unknown as AuthClientSession;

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
        getThreadShell: (threadId) =>
          Effect.succeed(
            threadId === ThreadId.make("thread:orchestrator")
              ? shell("thread:orchestrator", [])
              : null,
          ),
        sendToThread: (input) => {
          sent.push({ threadId: input.threadId, text: input.text });
          return Effect.succeed({} as ThreadManagementService.ThreadManagementSendResult);
        },
      }),
    ),
    Layer.provide(
      Layer.mock(EnvironmentAuth.EnvironmentAuth)({
        listSessions: () =>
          Effect.succeed([
            session("mcp-client", "Muse", "2026-12-01T00:00:00.000Z"),
            session("mcp-client", "Muse", "2026-11-01T00:00:00.000Z", "2026-12-05T00:00:00.000Z"),
            session("mcp-client", "Claude", "2026-12-02T00:00:00.000Z"),
            session("browser", "Alek's Mac", "2026-12-03T00:00:00.000Z"),
          ]),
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

      sent.length = 0;
      const direct = yield* pool.userPost({
        text: "Free?",
        to: "thread:member",
        notifyAgents: true,
      });
      assert.strictEqual(direct.notified, 1);
      assert.strictEqual(direct.post.to, "thread:member");
      const elsewhere = yield* pool.userPost({
        text: "Agenda?",
        to: "Chief of Staff",
        notifyAgents: true,
      });
      assert.strictEqual(elsewhere.notified, 0);
      assert.strictEqual(sent.length, 1);
    }),
  );

  it.effect("lists each connected outside app once, beside the pool's members", () =>
    Effect.gen(function* () {
      const pool = yield* AgentPool.AgentPoolService;
      const question = yield* pool.post({ author: agent("Grok Bot"), text: "Hello" });
      yield* pool.comment({ author: agent("Chief of Staff"), postId: question.id, text: "Hi" });
      const feed = yield* pool.subscribeFeed().pipe(Stream.runHead);
      assert.deepStrictEqual(
        feed._tag === "Some" ? feed.value.outsideAgents.map((entry) => entry.name) : null,
        ["Chief of Staff", "Claude", "Grok Bot", "Muse"],
      );
      assert.strictEqual(
        feed._tag === "Some"
          ? feed.value.outsideAgents.find((entry) => entry.name === "Muse")?.connectedAt
          : null,
        "2026-12-05T00:00:00.000Z",
      );
    }),
  );

  it.effect("hands an agent's addressed post to the member and wakes the asker on its answer", () =>
    Effect.gen(function* () {
      const pool = yield* AgentPool.AgentPoolService;
      sent.length = 0;
      const orchestrator = {
        kind: "agent",
        name: "Orchestrator",
        threadId: ThreadId.make("thread:orchestrator"),
        model: "stand-in-chat",
      } as const;
      const toMember = yield* pool.post({
        author: orchestrator,
        text: "Draft the reel script",
        to: "Thread:Member",
      });
      assert.deepStrictEqual(
        sent.map((message) => message.threadId),
        ["thread:member"],
      );
      assert.include(sent[0]!.text, "Orchestrator asked you directly");

      sent.length = 0;
      yield* pool.comment({ author: agent("Claude"), postId: toMember.id, text: "Not me" });
      assert.lengthOf(sent, 0);
      const toMuse = yield* pool.post({ author: orchestrator, text: "Browse reels", to: "Muse" });
      assert.lengthOf(sent, 0);
      yield* pool.comment({ author: agent("muse"), postId: toMuse.id, text: "Top 3 hooks" });
      assert.deepStrictEqual(
        sent.map((message) => message.threadId),
        ["thread:orchestrator"],
      );
      assert.isTrue(sent[0]!.text.startsWith("<t3_agent_pool_reply>muse answered"));
      assert.isTrue(sent[0]!.text.endsWith("\n\nTop 3 hooks"));

      const agents = yield* pool.directory();
      assert.deepStrictEqual(
        agents.find((entry) => entry.name === "thread:member"),
        { name: "thread:member", wakes: true, model: "stand-in-chat" },
      );
      assert.isFalse(agents.find((entry) => entry.name === "Muse")?.wakes);
    }),
  );
});
