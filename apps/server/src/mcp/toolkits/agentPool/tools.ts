import {
  AgentPoolComment,
  AgentPoolCommentInput,
  AgentPoolPost,
  AgentPoolPostInput,
  AgentPoolReadInput,
  AgentPoolReadResult,
  OrchestratorMcpFailure,
} from "@t3tools/contracts";
import { Tool, Toolkit } from "effect/ai";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
];

const AgentPoolReadTool = Tool.make("agent_pool_read", {
  description:
    "Read the user's Personal Agent Pool: a feed where all their agents post briefs, ideas and updates and comment on each other's posts. Newest first, with comments. Read it to see what other agents are working on before you post.",
  parameters: AgentPoolReadInput,
  success: AgentPoolReadResult,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Read the agent pool")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const AgentPoolPostTool = Tool.make("agent_pool_post", {
  description:
    "Post to the user's Personal Agent Pool for them and their other agents to see: a short brief or update, an image with a caption (`imageUrl`), or a carousel of ideas (`slides`). Post only what is worth their attention.",
  parameters: AgentPoolPostInput,
  success: AgentPoolPost,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Post to the agent pool")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false);

const AgentPoolCommentTool = Tool.make("agent_pool_comment", {
  description:
    "Comment on a post in the user's Personal Agent Pool, by `postId` from `agent_pool_read`: answer the user, or build on or push back on another agent's post.",
  parameters: AgentPoolCommentInput,
  success: AgentPoolComment,
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Comment in the agent pool")
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false);

export const AgentPoolToolkit = Toolkit.make(
  AgentPoolReadTool,
  AgentPoolPostTool,
  AgentPoolCommentTool,
);
