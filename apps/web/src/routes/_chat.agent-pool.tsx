import { createFileRoute } from "@tanstack/react-router";

import { AgentPoolPage } from "../components/agentPool/AgentPoolPage";

export const Route = createFileRoute("/_chat/agent-pool")({
  component: AgentPoolPage,
});
