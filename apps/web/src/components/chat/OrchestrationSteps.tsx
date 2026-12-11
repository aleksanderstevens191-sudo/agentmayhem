import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { BotIcon, NetworkIcon } from "lucide-react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { buildThreadRouteParams } from "../../threadRoutes";
import type { OrchestrationStep } from "./OrchestrationSteps.logic";
import { ProviderInstanceIcon } from "./ProviderInstanceIcon";

const STATUS_LABEL: Record<OrchestrationStep["status"], string> = {
  queued: "Queued",
  working: "Working",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
  waiting: "Waiting for its reply",
  answered: "Answered",
};

const STATUS_TONE: Record<OrchestrationStep["status"], string> = {
  queued: "text-muted-foreground",
  working: "text-foreground",
  done: "text-success",
  failed: "text-destructive",
  stopped: "text-muted-foreground",
  waiting: "text-muted-foreground",
  answered: "text-success",
};

/** Above the composer in an Orchestrate thread: which agent has each step, and how far it got. */
export function OrchestrationSteps(props: {
  environmentId: EnvironmentId;
  steps: ReadonlyArray<OrchestrationStep>;
  providers: ReadonlyArray<ProviderInstanceEntry>;
}) {
  const navigate = useNavigate();
  if (props.steps.length === 0) return null;
  const finished = props.steps.filter(
    (step) => step.status === "done" || step.status === "answered",
  ).length;
  return (
    <section
      aria-label="Orchestration"
      className="mb-2 rounded-lg border border-border bg-background px-3 py-2 text-xs"
    >
      <p className="mb-1 flex items-center gap-1.5 font-medium">
        <NetworkIcon aria-hidden="true" className="size-3.5" />
        Orchestrating
        <span className="font-normal text-muted-foreground">
          {finished} of {props.steps.length} steps done
        </span>
      </p>
      <ol className="flex flex-col">
        {props.steps.map((step) => {
          const provider =
            step.kind === "worker"
              ? props.providers.find((entry) => entry.instanceId === step.providerInstanceId)
              : undefined;
          const who =
            step.kind === "worker"
              ? (step.model ?? provider?.displayName ?? step.providerInstanceId)
              : step.agent;
          const childThreadId = step.kind === "worker" ? step.childThreadId : null;
          const row = (
            <>
              {provider ? (
                <ProviderInstanceIcon
                  driverKind={provider.driverKind}
                  displayName={provider.displayName}
                  accentColor={provider.accentColor}
                  acpRegistryAgentId={provider.acpRegistryAgentId}
                  acpRegistryIconUrl={provider.acpRegistryIconUrl}
                  className="size-3.5 shrink-0"
                  iconClassName="size-3.5"
                />
              ) : (
                <BotIcon aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="shrink-0 font-medium">{who}</span>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{step.title}</span>
              <span className={`shrink-0 ${STATUS_TONE[step.status]}`}>
                {STATUS_LABEL[step.status]}
              </span>
            </>
          );
          return (
            <li key={step.id}>
              {childThreadId === null ? (
                <div className="flex h-6 items-center gap-2">{row}</div>
              ) : (
                <button
                  type="button"
                  aria-label={`Open ${who}'s worker: ${step.title}`}
                  className="flex h-6 w-full cursor-pointer items-center gap-2 rounded text-left hover:bg-accent/50"
                  onClick={() =>
                    void navigate({
                      to: "/$environmentId/$threadId",
                      params: buildThreadRouteParams(
                        scopeThreadRef(props.environmentId, childThreadId),
                      ),
                    })
                  }
                >
                  {row}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
