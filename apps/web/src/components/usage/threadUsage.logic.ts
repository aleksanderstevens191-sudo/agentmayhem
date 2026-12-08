import type {
  ProviderDriverKind,
  ProviderInstanceId,
  ServerProvider,
  ServerProviderUsageLimits,
  ThreadId,
  ThreadTokenTotals,
} from "@t3tools/contracts";
import { limitsNotice } from "@t3tools/shared/usageLimits";

export const THREAD_USAGE_WINDOW_DAYS = 7;

// Only these drivers report per-turn token totals, so other accounts show no thread list.
const DRIVERS_WITH_THREAD_TOKENS: ReadonlySet<string> = new Set(["claudeAgent", "codex"]);

export interface UsageAccount {
  readonly instanceId: ProviderInstanceId;
  readonly driver: ProviderDriverKind;
  readonly name: string;
  readonly plan: string | null;
  readonly accentColor: string | undefined;
  readonly limits: ServerProviderUsageLimits | null;
  /** Why no bars show, in plain words; null when the account has limit bars. */
  readonly limitsNote: string | null;
  readonly reportsThreadTokens: boolean;
}

export interface ThreadUsageRow {
  readonly threadId: ThreadId;
  readonly instanceIds: ReadonlyArray<ProviderInstanceId>;
  readonly tokens: number;
  readonly share: number;
}

/** One entry per enabled provider instance, the current one first. */
export function usageAccounts(
  providers: ReadonlyArray<ServerProvider>,
  driverLabel: (driver: ProviderDriverKind) => string,
  currentInstanceId: ProviderInstanceId | null,
): UsageAccount[] {
  const accounts = providers
    .filter((provider) => provider.enabled)
    .map((provider): UsageAccount => {
      const label = driverLabel(provider.driver);
      const name = provider.displayName?.trim() || label;
      const limits = provider.usageLimits ?? null;
      return {
        instanceId: provider.instanceId,
        driver: provider.driver,
        name,
        plan: provider.auth.label?.trim() || null,
        accentColor: provider.accentColor,
        limits,
        limitsNote:
          limits === null
            ? `${label} hasn't reported plan limits. Check it in Settings → Providers.`
            : limitsNotice(limits),
        reportsThreadTokens: DRIVERS_WITH_THREAD_TOKENS.has(provider.driver),
      };
    });
  return accounts.toSorted(
    (left, right) =>
      Number(right.instanceId === currentInstanceId) -
      Number(left.instanceId === currentInstanceId),
  );
}

/** Threads by tokens, heaviest first. Null `instanceId` sums every account a thread used. */
export function threadUsageRows(
  totals: ThreadTokenTotals | null,
  instanceId: ProviderInstanceId | null,
): { readonly rows: ThreadUsageRow[]; readonly totalTokens: number } {
  const byThread = new Map<ThreadId, { tokens: number; instanceIds: ProviderInstanceId[] }>();
  for (const entry of totals?.entries ?? []) {
    if (instanceId !== null && entry.providerInstanceId !== instanceId) continue;
    const row = byThread.get(entry.threadId) ?? { tokens: 0, instanceIds: [] };
    row.tokens += entry.tokens;
    if (!row.instanceIds.includes(entry.providerInstanceId)) {
      row.instanceIds.push(entry.providerInstanceId);
    }
    byThread.set(entry.threadId, row);
  }
  // The account totals include threads the list leaves out, such as archived ones.
  let totalTokens = 0;
  for (const account of totals?.accountTotals ?? []) {
    if (instanceId === null || account.providerInstanceId === instanceId) {
      totalTokens += account.tokens;
    }
  }
  const rows = [...byThread]
    .map(([threadId, row]) => ({
      threadId,
      instanceIds: row.instanceIds,
      tokens: row.tokens,
      share: totalTokens === 0 ? 0 : row.tokens / totalTokens,
    }))
    .toSorted((left, right) => right.tokens - left.tokens);
  return { rows, totalTokens };
}

/** Start of the thread window, floored to the hour so the query key stays put for an hour. */
export function threadUsageSince(nowMs: number): string {
  const hour = 3_600_000;
  return new Date(
    Math.floor(nowMs / hour) * hour - THREAD_USAGE_WINDOW_DAYS * 24 * hour,
  ).toISOString();
}
