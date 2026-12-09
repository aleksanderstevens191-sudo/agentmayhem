import {
  AGENT_POOL_FEED_LIMIT,
  AGENT_POOL_TAG,
  AgentPoolAuthor,
  AgentPoolCommentId,
  AgentPoolError,
  type AgentPoolComment,
  type AgentPoolCommentInput,
  type AgentPoolFeed,
  type AgentPoolMember,
  type AgentPoolOutsideAgent,
  type AgentPoolPost,
  AgentPoolPostId,
  type AgentPoolPostInput,
  type AgentPoolSetMemberInput,
  type AgentPoolSetSavedInput,
  AgentPoolSlide,
  type AgentPoolUserPostInput,
  CommandId,
  MessageId,
  NonNegativeInt,
} from "@t3tools/contracts";
import { t3AgentPoolPrompt } from "@t3tools/provider-core/server/orchestrationInstructions";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import * as EnvironmentAuth from "../auth/EnvironmentAuth.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";

export interface AgentPoolNewPost extends AgentPoolPostInput {
  readonly author: AgentPoolAuthor;
  readonly to?: string | undefined;
}

export interface AgentPoolNewComment extends AgentPoolCommentInput {
  readonly author: AgentPoolAuthor;
}

export class AgentPoolService extends Context.Service<
  AgentPoolService,
  {
    readonly subscribeFeed: () => Stream.Stream<AgentPoolFeed, AgentPoolError>;
    /** Newest first, with every comment oldest first. */
    readonly read: (input: {
      readonly limit: number;
      readonly before?: string | undefined;
      /** Also every post the user saved, however old, so Saved never loses one. */
      readonly withSaved?: boolean;
    }) => Effect.Effect<ReadonlyArray<AgentPoolPost>, AgentPoolError>;
    readonly post: (input: AgentPoolNewPost) => Effect.Effect<AgentPoolPost, AgentPoolError>;
    readonly comment: (
      input: AgentPoolNewComment,
    ) => Effect.Effect<AgentPoolComment, AgentPoolError>;
    /** The user's post, sent on to every member when asked. */
    readonly userPost: (input: AgentPoolUserPostInput) => Effect.Effect<
      {
        readonly post: AgentPoolPost;
        readonly notified: number;
      },
      AgentPoolError
    >;
    readonly setSaved: (input: AgentPoolSetSavedInput) => Effect.Effect<void, AgentPoolError>;
    readonly deletePost: (postId: AgentPoolPostId) => Effect.Effect<void, AgentPoolError>;
    readonly setMember: (input: AgentPoolSetMemberInput) => Effect.Effect<void, AgentPoolError>;
  }
>()("t3/agentPool/AgentPoolService") {}

const USER_AUTHOR: AgentPoolAuthor = { kind: "user", name: "You", threadId: null, model: null };

const PostRow = Schema.Struct({
  id: Schema.String,
  authorJson: Schema.String,
  text: Schema.String,
  to: Schema.NullOr(Schema.String),
  imageUrl: Schema.NullOr(Schema.String),
  slidesJson: Schema.String,
  saved: Schema.Number,
  savedSlidesJson: Schema.String,
  createdAt: Schema.String,
});
type PostRow = typeof PostRow.Type;

const CommentRow = Schema.Struct({
  id: Schema.String,
  postId: Schema.String,
  authorJson: Schema.String,
  text: Schema.String,
  createdAt: Schema.String,
});
type CommentRow = typeof CommentRow.Type;

const AuthorJson = Schema.fromJsonString(AgentPoolAuthor);
const SlidesJson = Schema.fromJsonString(Schema.Array(AgentPoolSlide));
const IndexesJson = Schema.fromJsonString(Schema.Array(NonNegativeInt));
const decodeAuthor = Schema.decodeUnknownEffect(AuthorJson);
const encodeAuthor = Schema.encodeEffect(AuthorJson);
const decodeSlides = Schema.decodeUnknownEffect(SlidesJson);
const encodeSlides = Schema.encodeEffect(SlidesJson);
const decodeIndexes = Schema.decodeUnknownEffect(IndexesJson);
const encodeIndexes = Schema.encodeEffect(IndexesJson);

const poolError = (message: string) => () => new AgentPoolError({ message });

export const layer = Layer.effect(
  AgentPoolService,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const random = yield* SecureRandom.SecureRandom;
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const auth = yield* EnvironmentAuth.EnvironmentAuth;
    const changes = yield* PubSub.sliding<void>(1);
    const changed = PubSub.publish(changes, undefined);

    const uuid = random.uuidV4().pipe(Effect.orDie);
    const nowIso = DateTime.now.pipe(Effect.map(DateTime.formatIso));

    const toComment = (row: CommentRow) =>
      decodeAuthor(row.authorJson).pipe(
        Effect.map((author): AgentPoolComment => ({
          id: AgentPoolCommentId.make(row.id),
          postId: AgentPoolPostId.make(row.postId),
          author,
          text: row.text,
          createdAt: row.createdAt,
        })),
      );

    const toPost = (row: PostRow, comments: ReadonlyArray<AgentPoolComment>) =>
      Effect.all({
        author: decodeAuthor(row.authorJson),
        slides: decodeSlides(row.slidesJson),
        savedSlides: decodeIndexes(row.savedSlidesJson),
      }).pipe(
        Effect.map(({ author, slides, savedSlides }): AgentPoolPost => ({
          id: AgentPoolPostId.make(row.id),
          author,
          text: row.text,
          to: row.to,
          imageUrl: row.imageUrl,
          slides,
          comments,
          saved: row.saved !== 0,
          savedSlides,
          createdAt: row.createdAt,
        })),
      );

    const read: AgentPoolService["Service"]["read"] = Effect.fn("AgentPoolService.read")(
      function* ({ limit, before, withSaved = false }) {
        const rows = yield* sql<PostRow>`
          SELECT
            post_id AS "id",
            author_json AS "authorJson",
            text AS "text",
            addressed_to AS "to",
            image_url AS "imageUrl",
            slides_json AS "slidesJson",
            saved AS "saved",
            saved_slides_json AS "savedSlidesJson",
            created_at AS "createdAt"
          FROM agent_pool_posts
          WHERE ${
            withSaved
              ? sql`post_id IN (
                  SELECT post_id FROM agent_pool_posts
                  ORDER BY created_at DESC, post_id DESC
                  LIMIT ${limit}
                ) OR saved = 1 OR saved_slides_json <> '[]'`
              : before === undefined
                ? sql`1 = 1`
                : sql`created_at < ${before}`
          }
          ORDER BY created_at DESC, post_id DESC
          LIMIT ${withSaved ? -1 : limit}
        `;
        if (rows.length === 0) return [];
        const commentRows = yield* sql<CommentRow>`
          SELECT
            comment_id AS "id",
            post_id AS "postId",
            author_json AS "authorJson",
            text AS "text",
            created_at AS "createdAt"
          FROM agent_pool_comments
          WHERE ${sql.in(
            "post_id",
            rows.map((row) => row.id),
          )}
          ORDER BY created_at ASC, comment_id ASC
        `;
        const comments = yield* Effect.forEach(commentRows, toComment);
        return yield* Effect.forEach(rows, (row) =>
          toPost(
            row,
            comments.filter((comment) => comment.postId === row.id),
          ),
        );
      },
      Effect.mapError(poolError("Could not read the agent pool.")),
    );

    const members = threads.listProjectThreads({ includeSubagents: false }).pipe(
      Effect.map((shells) =>
        shells
          .filter(
            (shell) =>
              shell.archivedAt === null &&
              shell.deletedAt === null &&
              shell.tags?.includes(AGENT_POOL_TAG) === true,
          )
          .map((shell): AgentPoolMember => ({
            threadId: shell.id,
            projectId: shell.projectId,
            title: shell.title,
            model: shell.modelSelection.model,
          }))
          .toSorted((a, b) => a.title.localeCompare(b.title)),
      ),
      Effect.mapError(poolError("Could not list the agent pool's members.")),
    );

    // Every connected app once, plus each bot that signed its own name in the feed.
    const outsideAgents = (posts: ReadonlyArray<AgentPoolPost>) =>
      auth.listSessions().pipe(
        Effect.map((sessions) => {
          const byName = new Map<string, AgentPoolOutsideAgent>();
          const seen = (name: string, connectedAt: string) => {
            const known = byName.get(name);
            if (known === undefined || known.connectedAt < connectedAt) {
              byName.set(name, { name, connectedAt });
            }
          };
          for (const session of sessions) {
            if (session.subject !== EnvironmentAuth.MCP_CLIENT_SUBJECT) continue;
            seen(
              session.client.label ?? "MCP client",
              DateTime.formatIso(session.lastConnectedAt ?? session.issuedAt),
            );
          }
          for (const entry of posts.flatMap((post) => [post, ...post.comments])) {
            if (entry.author.kind === "agent" && entry.author.threadId === null) {
              seen(entry.author.name, entry.createdAt);
            }
          }
          return [...byName.values()].toSorted((a, b) => a.name.localeCompare(b.name));
        }),
        Effect.mapError(poolError("Could not list the connected outside agents.")),
      );

    const feed = Effect.gen(function* () {
      const posts = yield* read({ limit: AGENT_POOL_FEED_LIMIT, withSaved: true });
      return {
        posts,
        members: yield* members,
        outsideAgents: yield* outsideAgents(posts),
      } satisfies AgentPoolFeed;
    });

    const subscribeFeed: AgentPoolService["Service"]["subscribeFeed"] = () =>
      Stream.unwrap(
        Effect.gen(function* () {
          // Subscribe before reading so a change between the two is not missed.
          const subscription = yield* PubSub.subscribe(changes);
          return Stream.concat(
            Stream.fromEffect(feed),
            Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => feed)),
          );
        }),
      );

    const post: AgentPoolService["Service"]["post"] = Effect.fn("AgentPoolService.post")(
      function* (input) {
        const created: AgentPoolPost = {
          id: AgentPoolPostId.make(yield* uuid),
          author: input.author,
          text: input.text,
          to: input.to ?? null,
          imageUrl: input.imageUrl ?? null,
          slides: input.slides ?? [],
          comments: [],
          saved: false,
          savedSlides: [],
          createdAt: yield* nowIso,
        };
        const authorJson = yield* encodeAuthor(created.author);
        const slidesJson = yield* encodeSlides(created.slides);
        yield* sql`
          INSERT INTO agent_pool_posts
            (post_id, author_json, text, addressed_to, image_url, slides_json, created_at)
          VALUES (
            ${created.id},
            ${authorJson},
            ${created.text},
            ${created.to},
            ${created.imageUrl},
            ${slidesJson},
            ${created.createdAt}
          )
        `;
        yield* changed;
        return created;
      },
      Effect.mapError(poolError("Could not save the post.")),
    );

    const comment: AgentPoolService["Service"]["comment"] = Effect.fn("AgentPoolService.comment")(
      function* (input) {
        const created: AgentPoolComment = {
          id: AgentPoolCommentId.make(yield* uuid),
          postId: input.postId,
          author: input.author,
          text: input.text,
          createdAt: yield* nowIso,
        };
        const authorJson = yield* encodeAuthor(created.author).pipe(
          Effect.mapError(poolError("Could not save the comment.")),
        );
        const inserted = yield* sql<{ readonly comment_id: string }>`
          INSERT INTO agent_pool_comments (comment_id, post_id, author_json, text, created_at)
          SELECT ${created.id}, post_id, ${authorJson}, ${created.text}, ${created.createdAt}
          FROM agent_pool_posts
          WHERE post_id = ${input.postId}
          RETURNING comment_id
        `.pipe(Effect.mapError(poolError("Could not save the comment.")));
        if (inserted.length === 0) {
          return yield* new AgentPoolError({ message: `No post has id ${input.postId}.` });
        }
        yield* changed;
        return created;
      },
    );

    const userPost: AgentPoolService["Service"]["userPost"] = Effect.fn(
      "AgentPoolService.userPost",
    )(function* (input) {
      const created = yield* post({
        author: USER_AUTHOR,
        text: input.text,
        to: input.to,
        ...(input.imageUrl === undefined ? {} : { imageUrl: input.imageUrl }),
      });
      if (!input.notifyAgents) return { post: created, notified: 0 };
      const text = t3AgentPoolPrompt(
        created.id,
        created.imageUrl === null ? created.text : `${created.text}\n\nImage: ${created.imageUrl}`,
        input.to !== undefined,
      );
      // A member that cannot take the message (deleted provider, busy limits) is skipped.
      const asked = (yield* members).filter(
        (member) => input.to === undefined || member.title === input.to,
      );
      const sent = yield* Effect.forEach(
        asked,
        (member) =>
          Effect.gen(function* () {
            const id = yield* uuid;
            yield* threads.sendToThread({
              projectId: member.projectId,
              commandId: CommandId.make(`agent-pool:${id}`),
              threadId: member.threadId,
              messageId: MessageId.make(`agent-pool:${id}`),
              text,
              attachments: [],
              mode: "queue",
              createdBy: "user",
              creationSource: "server",
            });
          }).pipe(
            Effect.as(true),
            Effect.catch((cause) =>
              Effect.logWarning("Could not send an agent pool post to a member", {
                threadId: member.threadId,
                cause,
              }).pipe(Effect.as(false)),
            ),
          ),
        { concurrency: 4 },
      );
      return { post: created, notified: sent.filter(Boolean).length };
    });

    const setSaved: AgentPoolService["Service"]["setSaved"] = Effect.fn(
      "AgentPoolService.setSaved",
    )(
      function* ({ postId, saved, slideIndex }) {
        if (slideIndex === undefined) {
          yield* sql`UPDATE agent_pool_posts SET saved = ${saved ? 1 : 0} WHERE post_id = ${postId}`;
        } else {
          const rows = yield* sql<{ readonly savedSlidesJson: string }>`
            SELECT saved_slides_json AS "savedSlidesJson" FROM agent_pool_posts WHERE post_id = ${postId}
          `;
          const current =
            rows[0] === undefined ? [] : yield* decodeIndexes(rows[0].savedSlidesJson);
          const next = saved
            ? [...new Set([...current, slideIndex])].toSorted((a, b) => a - b)
            : current.filter((index) => index !== slideIndex);
          const nextJson = yield* encodeIndexes(next);
          yield* sql`
            UPDATE agent_pool_posts SET saved_slides_json = ${nextJson} WHERE post_id = ${postId}
          `;
        }
        yield* changed;
      },
      Effect.mapError(poolError("Could not save that.")),
    );

    const deletePost: AgentPoolService["Service"]["deletePost"] = Effect.fn(
      "AgentPoolService.deletePost",
    )(
      function* (postId) {
        yield* sql.withTransaction(
          Effect.all([
            sql`DELETE FROM agent_pool_comments WHERE post_id = ${postId}`,
            sql`DELETE FROM agent_pool_posts WHERE post_id = ${postId}`,
          ]),
        );
        yield* changed;
      },
      Effect.mapError(poolError("Could not delete the post.")),
    );

    const setMember: AgentPoolService["Service"]["setMember"] = Effect.fn(
      "AgentPoolService.setMember",
    )(
      function* ({ threadId, member }) {
        const id = yield* uuid;
        yield* threads.dispatch({
          type: "thread.tag.set",
          commandId: CommandId.make(`agent-pool:${id}`),
          threadId,
          tag: AGENT_POOL_TAG,
          tagged: member,
        });
        yield* changed;
      },
      Effect.mapError(poolError("Could not change the agent pool's members.")),
    );

    return AgentPoolService.of({
      subscribeFeed,
      read,
      post,
      comment,
      userPost,
      setSaved,
      deletePost,
      setMember,
    });
  }),
);
