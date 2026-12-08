import type {
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  ServerProvider,
  ThreadId,
} from "@t3tools/contracts";
import { formatTokens } from "@t3tools/shared/usageFormat";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRightIcon } from "lucide-react";
import { useState } from "react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { useQuietThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { providerClients } from "../settings/providerDriverMeta";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { LimitWindows } from "./UsageLimits";
import { readUsagePagePreferences, saveUsagePagePreferences } from "./usagePagePreferences";
import {
  THREAD_USAGE_WINDOW_DAYS,
  threadUsageRows,
  threadUsageSince,
  usageAccounts,
  type UsageAccount,
} from "./threadUsage.logic";

const ALL = "all";

const driverLabel = (driver: ProviderDriverKind) =>
  providerClients.get(driver)?.label ?? String(driver);

/** Per-thread token totals for the last week; `null` environment skips the request. */
function useThreadTokenTotals(environmentId: EnvironmentId | null) {
  const nowMinute = useNowMinute();
  const sinceTime = threadUsageSince(Date.parse(`${nowMinute}:00Z`));
  return useEnvironmentQuery(
    environmentId === null
      ? null
      : serverEnvironment.threadTokenTotals({ environmentId, input: { sinceTime } }),
  );
}

/**
 * Every account's plan limits and the threads that used it most, with a picker per account.
 * Starts on the current thread's account.
 */
export function AccountUsageBrowser({
  environmentId,
  providers,
  currentInstanceId,
  threadLimit,
  onOpenThread,
}: {
  readonly environmentId: EnvironmentId;
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly currentInstanceId: ProviderInstanceId | null;
  /** Rows to list; `null` lists them all. */
  readonly threadLimit: number | null;
  readonly onOpenThread?: () => void;
}) {
  const accounts = usageAccounts(providers, driverLabel, currentInstanceId);
  const [picked, setPicked] = useState<string>(currentInstanceId ?? ALL);
  const selected = accounts.find((account) => account.instanceId === picked) ?? null;
  const totals = useThreadTokenTotals(environmentId);
  const nowMinute = useNowMinute();
  const now = Date.parse(`${nowMinute}:00Z`);
  const { rows, totalTokens } = threadUsageRows(totals.data, selected?.instanceId ?? null);
  const shownRows = threadLimit === null ? rows : rows.slice(0, threadLimit);
  const shownAccounts = selected === null ? accounts : [selected];
  const iconFor = new Map(accounts.map((account) => [account.instanceId, account]));

  if (accounts.length === 0) {
    return <p className="text-sm text-muted-foreground">No providers are turned on.</p>;
  }

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {accounts.length > 1 ? (
        <ToggleGroup
          aria-label="Account"
          variant="segmented"
          value={[selected?.instanceId ?? ALL]}
          onValueChange={(next) => {
            const value = next[0];
            if (value) setPicked(value);
          }}
        >
          <Toggle value={ALL}>All</Toggle>
          {accounts.map((account) => (
            <Toggle
              key={account.instanceId}
              value={account.instanceId}
              title={account.name}
              aria-label={account.name}
            >
              <ProviderInstanceIcon
                driverKind={account.driver}
                displayName={account.name}
                accentColor={account.accentColor}
                size="compact"
              />
            </Toggle>
          ))}
        </ToggleGroup>
      ) : null}

      <div className="flex flex-col gap-3">
        {shownAccounts.map((account) => (
          <AccountLimits key={account.instanceId} account={account} now={now} />
        ))}
      </div>

      <div className="flex flex-col gap-1.5 border-t pt-3">
        <div className="flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
          <span>Threads using the most</span>
          {totalTokens > 0 ? (
            <span className="tabular-nums">
              share of {formatTokens(totalTokens)} tokens · {THREAD_USAGE_WINDOW_DAYS} days
            </span>
          ) : null}
        </div>
        {selected !== null && !selected.reportsThreadTokens ? (
          <p className="text-xs text-muted-foreground">
            {driverLabel(selected.driver)} doesn't report tokens per turn, so its threads can't be
            ranked. Only Claude and Codex do.
          </p>
        ) : totals.error && totals.data === null ? (
          <p className="text-xs text-muted-foreground">Could not load thread usage.</p>
        ) : totals.data === null ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : shownRows.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {totalTokens > 0
              ? "All of it went to threads that are now archived."
              : `No token use in the last ${THREAD_USAGE_WINDOW_DAYS} days.`}
          </p>
        ) : (
          <ul className="flex flex-col">
            {shownRows.map((row) => (
              <ThreadUsageRowItem
                key={row.threadId}
                environmentId={environmentId}
                threadId={row.threadId}
                tokens={row.tokens}
                share={row.share}
                accounts={
                  selected === null ? row.instanceIds.flatMap((id) => iconFor.get(id) ?? []) : []
                }
                {...(onOpenThread ? { onOpen: onOpenThread } : {})}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AccountLimits({ account, now }: { readonly account: UsageAccount; readonly now: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <ProviderInstanceIcon
          driverKind={account.driver}
          displayName={account.name}
          accentColor={account.accentColor}
          size="compact"
        />
        <span className="truncate">
          {account.name}
          {account.plan ? ` · ${account.plan}` : null}
        </span>
      </span>
      {account.limitsNote !== null || account.limits === null ? (
        <span className="text-xs text-muted-foreground/80">{account.limitsNote}</span>
      ) : (
        <LimitWindows
          compact
          driver={account.driver}
          accentColor={account.accentColor}
          windows={account.limits.windows}
          now={now}
        />
      )}
    </div>
  );
}

function ThreadUsageRowItem({
  environmentId,
  threadId,
  tokens,
  share,
  accounts,
  onOpen,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly tokens: number;
  readonly share: number;
  readonly accounts: ReadonlyArray<UsageAccount>;
  readonly onOpen?: () => void;
}) {
  const navigate = useNavigate();
  const shell = useQuietThreadShell({ environmentId, threadId });
  const title = shell?.title ?? "Thread not loaded";
  return (
    <li>
      <button
        type="button"
        disabled={shell === null}
        className="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-1 text-start text-sm hover:bg-accent disabled:cursor-default disabled:hover:bg-transparent"
        onClick={() => {
          onOpen?.();
          void navigate({ to: "/$environmentId/$threadId", params: { environmentId, threadId } });
        }}
      >
        {accounts.map((account) => (
          <ProviderInstanceIcon
            key={account.instanceId}
            driverKind={account.driver}
            displayName={account.name}
            accentColor={account.accentColor}
            size="compact"
          />
        ))}
        <span className={shell === null ? "truncate text-muted-foreground" : "truncate"}>
          {title}
        </span>
        <span className="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums">
          {formatTokens(tokens)} · {Math.round(share * 100)}%
        </span>
      </button>
    </li>
  );
}

export function SeeAllUsageLink({ onNavigate }: { readonly onNavigate?: () => void }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="flex w-full items-center justify-between rounded-md px-1 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
      onClick={() => {
        onNavigate?.();
        // The page opens on its last view; this link is about limits and threads.
        saveUsagePagePreferences({ ...readUsagePagePreferences(), metric: "limits" });
        void navigate({ to: "/usage" });
      }}
    >
      See all usage
      <ArrowRightIcon className="size-3.5" aria-hidden />
    </button>
  );
}
