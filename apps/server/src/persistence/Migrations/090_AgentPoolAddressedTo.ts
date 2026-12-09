import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const columns = yield* sql<{ readonly name: string }>`PRAGMA table_info(agent_pool_posts)`;
  if (columns.some((column) => column.name === "addressed_to")) return;
  yield* sql`ALTER TABLE agent_pool_posts ADD COLUMN addressed_to TEXT`;
});
