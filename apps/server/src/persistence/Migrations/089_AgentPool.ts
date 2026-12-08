import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE IF NOT EXISTS agent_pool_posts (
      post_id TEXT PRIMARY KEY,
      author_json TEXT NOT NULL,
      text TEXT NOT NULL,
      image_url TEXT,
      slides_json TEXT NOT NULL,
      saved INTEGER NOT NULL DEFAULT 0,
      saved_slides_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS idx_agent_pool_posts_created
    ON agent_pool_posts (created_at DESC)
  `;
  yield* sql`
    CREATE TABLE IF NOT EXISTS agent_pool_comments (
      comment_id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL,
      author_json TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    )
  `;
  yield* sql`
    CREATE INDEX IF NOT EXISTS idx_agent_pool_comments_post
    ON agent_pool_comments (post_id, created_at)
  `;
});
