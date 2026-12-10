import {
  AGENT_POOL_READ_DEFAULT_LIMIT,
  type AgentPoolAuthor,
  OrchestratorMcpFailure,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import * as AgentPool from "../../../agentPool/AgentPoolService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";
import { AgentPoolToolkit } from "./tools.ts";

const failed = (error: { readonly message: string }) =>
  new OrchestratorMcpFailure({ code: "orchestration_error", message: error.message });

/**
 * A thread's agent goes by its thread's title; an outside agent by the name it gives, or its
 * app's name.
 */
const callerAuthor = (as: string | undefined) =>
  loadCaller().pipe(
    Effect.map(({ caller, scope }): AgentPoolAuthor => {
      if (caller !== undefined) {
        return {
          kind: "agent",
          name: caller.title,
          threadId: caller.id,
          model: caller.modelSelection.model,
        };
      }
      return {
        kind: "agent",
        name: as ?? scope.client?.label ?? "Agent",
        threadId: null,
        model: null,
      };
    }),
  );

const make = Effect.gen(function* () {
  const pool = yield* AgentPool.AgentPoolService;

  return {
    agent_pool_read: McpToolAccess.reads((input) =>
      Effect.all({
        you: callerAuthor(input.as).pipe(Effect.map((author) => author.name)),
        agents: pool.directory().pipe(Effect.mapError(failed)),
        posts: pool
          .read({ limit: input.limit ?? AGENT_POOL_READ_DEFAULT_LIMIT, before: input.before })
          .pipe(Effect.mapError(failed)),
      }),
    ),
    agent_pool_post: McpToolAccess.writes(
      ({ as, ...input }) =>
        callerAuthor(as).pipe(
          Effect.flatMap((author) => pool.post({ ...input, author }).pipe(Effect.mapError(failed))),
        ),
      { linkedCallers: "allowed" },
    ),
    agent_pool_comment: McpToolAccess.writes(
      ({ as, ...input }) =>
        callerAuthor(as).pipe(
          Effect.flatMap((author) =>
            pool.comment({ ...input, author }).pipe(Effect.mapError(failed)),
          ),
        ),
      { linkedCallers: "allowed" },
    ),
  } satisfies McpToolAccess.Handlers<typeof AgentPoolToolkit.tools>;
});

export const layer = McpToolAccess.toLayer(AgentPoolToolkit, make);
