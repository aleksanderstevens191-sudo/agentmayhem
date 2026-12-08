/** Guards that keep parallel browser agents from paying, posting, or handling secrets on their own. */

/** Most agent-controlled browsers ("cursors") whose threads run a turn at once, across the server. */
const BROWSER_CURSOR_LIMIT = 10;

export interface FieldAttributes {
  readonly type: string;
  readonly autocomplete: string;
  readonly hint: string;
}

const CARD_OR_ID_HINT =
  /card.?(?:number|num|no\b)|cc.?num|\bcvc\b|\bcvv\b|\bcsc\b|security.?code|expir|\bssn\b|social.?security|\biban\b|routing.?number|account.?number/i;

/** A field the user fills in themselves: passwords, one-time codes, and payment or identity numbers. */
export const secretFieldKind = (field: FieldAttributes): "password" | "payment" | null => {
  const type = field.type.toLowerCase();
  const autocomplete = field.autocomplete.toLowerCase();
  if (
    type === "password" ||
    /\b(?:current-password|new-password|one-time-code)\b/.test(autocomplete)
  )
    return "password";
  if (/\bcc-/.test(autocomplete) || CARD_OR_ID_HINT.test(field.hint)) return "payment";
  if (/\bpass(?:word|code|phrase)\b|\bpin\b|\botp\b/i.test(field.hint)) return "password";
  return null;
};

export const secretFieldMessage = (kind: "password" | "payment") =>
  `Refused: this is a ${kind === "password" ? "password or security code" : "payment or ID number"} field, and agents never type into those. Ask the user to take over this tab in the browser panel and fill it in themselves, then continue.`;

export interface ClickTarget {
  /** The clicked control's own label, such as a button's text. */
  readonly label: string;
  readonly submitsForm: boolean;
  readonly formHasSecret: boolean;
}

const PURCHASE =
  /\b(?:buy|purchase|place (?:my |your )?order|pay|pay now|confirm (?:and pay|order|purchase|payment)|complete (?:order|purchase|payment)|subscribe|donate|book now|start (?:my )?(?:free )?trial)\b/i;
const MESSAGE = /\b(?:send|post|publish|tweet|reply all)\b/i;
const DESTRUCTIVE =
  /\b(?:delete|remove account|close account|deactivate|transfer|withdraw|cancel (?:subscription|membership|order|plan))\b/i;
// Long labels are links or cards whose text merely mentions a word like "post".
const MAX_LABEL_CHARS = 40;

export type SensitiveClick = "purchase" | "message" | "destructive" | "secret-form";

export const sensitiveClickKind = (target: ClickTarget): SensitiveClick | null => {
  if (target.submitsForm && target.formHasSecret) return "secret-form";
  const label = target.label.trim();
  if (label.length === 0 || label.length > MAX_LABEL_CHARS) return null;
  if (PURCHASE.test(label)) return "purchase";
  if (MESSAGE.test(label)) return "message";
  if (DESTRUCTIVE.test(label)) return "destructive";
  return null;
};

const SENSITIVE_CLICK_NAMES: Record<SensitiveClick, string> = {
  purchase: "a purchase or payment",
  message: "sending or posting something",
  destructive: "deleting, cancelling, or moving money",
  "secret-form": "submitting a form with a password or payment details",
};

export const sensitiveClickMessage = (kind: SensitiveClick, label: string) =>
  `Not clicked: "${label.trim().slice(0, MAX_LABEL_CHARS)}" looks like ${SENSITIVE_CLICK_NAMES[kind]}. Ask the user to approve this exact action. Only after they say yes in their own message, click again with confirmed=true.`;

const hostOf = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.hostname.toLowerCase()
      : null;
  } catch {
    return null;
  }
};

/** The blocked entry that covers this URL: `bank.com` also covers `www.bank.com`. */
export const blockedSiteFor = (url: string, blockedSites: ReadonlyArray<string>): string | null => {
  const host = hostOf(url);
  if (host === null) return null;
  for (const entry of blockedSites) {
    const site = (hostOf(entry.includes("://") ? entry : `https://${entry.trim()}`) ?? "").replace(
      /^www\./,
      "",
    );
    if (site.length > 0 && (host === site || host.endsWith(`.${site}`))) return site;
  }
  return null;
};

export const blockedSiteMessage = (site: string) =>
  `Refused: ${site} is on the user's blocked sites list for agents (Settings → Browser). Tell the user, and do not try to reach it another way.`;

/**
 * Whether `threadId` may start driving another browser. A thread already driving one keeps going;
 * otherwise it may start only while fewer than the limit of other threads drive one in a turn.
 */
export const cursorLimitReached = (input: {
  readonly threadId: string;
  readonly agentTabThreadIds: Iterable<string>;
  readonly activeTurnThreadIds: ReadonlySet<string>;
  readonly limit?: number;
}): boolean => {
  const cursors = new Set<string>();
  for (const threadId of input.agentTabThreadIds) {
    if (threadId === input.threadId) return false;
    if (input.activeTurnThreadIds.has(threadId)) cursors.add(threadId);
  }
  return cursors.size >= (input.limit ?? BROWSER_CURSOR_LIMIT);
};

export const cursorLimitMessage = (limit = BROWSER_CURSOR_LIMIT) =>
  `Refused: ${limit} agents are already driving browsers, which is the most at once. Wait for one to finish, or tell the user.`;
