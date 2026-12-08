import type { EnvironmentId, ProviderInstanceId, ServerProvider } from "@t3tools/contracts";
import type { ContextWindowSnapshot } from "@t3tools/client-runtime/state/context-window";
import { useState } from "react";

import { formatContextWindowTokens } from "../../lib/contextWindow";
import { AccountUsageBrowser, SeeAllUsageLink } from "../usage/ThreadUsage";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { ComposerControl } from "./ComposerControl";

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function ContextRing({ usedPercent }: { readonly usedPercent: number | null }) {
  const used = Math.min(100, Math.max(0, usedPercent ?? 0));
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden data-composer-control-icon>
      <circle cx="8" cy="8" r={RADIUS} fill="none" stroke="var(--color-muted)" strokeWidth="2" />
      {used > 0 ? (
        <circle
          cx="8"
          cy="8"
          r={RADIUS}
          fill="none"
          stroke={used >= 85 ? "var(--color-warning)" : "var(--color-info)"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${(used / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`}
          transform="rotate(-90 8 8)"
        />
      ) : null}
    </svg>
  );
}

/** The context circle; tapping it shows each account's plan limits and its heaviest threads. */
export function ComposerUsageRing({
  environmentId,
  providers,
  currentInstanceId,
  contextWindow,
}: {
  readonly environmentId: EnvironmentId;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly currentInstanceId: ProviderInstanceId | null;
  readonly contextWindow: ContextWindowSnapshot | null;
}) {
  const [open, setOpen] = useState(false);
  const usedPercent = contextWindow?.usedPercentage ?? null;
  const contextLabel =
    contextWindow && usedPercent !== null
      ? `Context ${Math.round(usedPercent)}% full`
      : "Usage and limits";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<ComposerControl size="sm" className="px-1.5" aria-label={contextLabel} />}
      >
        <ContextRing usedPercent={usedPercent} />
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" width="lg">
        {open ? (
          <div className="flex flex-col gap-3">
            {contextWindow && usedPercent !== null ? (
              <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
                <span>This thread's context</span>
                <span className="tabular-nums">
                  {formatContextWindowTokens(contextWindow.usedTokens)}
                  {contextWindow.maxTokens
                    ? ` / ${formatContextWindowTokens(contextWindow.maxTokens)}`
                    : ""}{" "}
                  · {Math.round(usedPercent)}%
                </span>
              </div>
            ) : null}
            <AccountUsageBrowser
              environmentId={environmentId}
              providers={providers}
              currentInstanceId={currentInstanceId}
              threadLimit={6}
              onOpenThread={() => setOpen(false)}
            />
            <div className="border-t pt-2">
              <SeeAllUsageLink onNavigate={() => setOpen(false)} />
            </div>
          </div>
        ) : null}
      </PopoverPopup>
    </Popover>
  );
}
