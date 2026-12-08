import { describe, expect, it } from "@effect/vitest";

import {
  blockedSiteFor,
  claimCursorSlot,
  secretFieldKind,
  sensitiveClickKind,
} from "./BrowserAgentSafety.ts";

describe("secretFieldKind", () => {
  it.each([
    [{ type: "password", autocomplete: "", hint: "" }, "password"],
    [{ type: "text", autocomplete: "one-time-code", hint: "" }, "password"],
    [{ type: "text", autocomplete: "cc-number", hint: "" }, "payment"],
    [{ type: "tel", autocomplete: "", hint: "cardnumber Card number" }, "payment"],
    [{ type: "text", autocomplete: "", hint: "cvc Security code" }, "payment"],
    [{ type: "text", autocomplete: "", hint: "Enter your PIN" }, "password"],
    [{ type: "email", autocomplete: "username", hint: "email Email address" }, null],
    [{ type: "search", autocomplete: "", hint: "q Search Pinterest" }, null],
  ] as const)("classifies %o as %s", (field, kind) => {
    expect(secretFieldKind(field)).toBe(kind);
  });
});

describe("sensitiveClickKind", () => {
  it.each([
    [{ label: "Place your order", submitsForm: true, formHasSecret: false }, "purchase"],
    [{ label: "Buy now", submitsForm: false, formHasSecret: false }, "purchase"],
    [{ label: "Pay $12.99", submitsForm: false, formHasSecret: false }, "purchase"],
    [{ label: "Send", submitsForm: false, formHasSecret: false }, "message"],
    [{ label: "Post", submitsForm: true, formHasSecret: false }, "message"],
    [{ label: "Delete account", submitsForm: false, formHasSecret: false }, "destructive"],
    [{ label: "Sign in", submitsForm: true, formHasSecret: true }, "secret-form"],
    [{ label: "Add to cart", submitsForm: false, formHasSecret: false }, null],
    [{ label: "Proceed to checkout", submitsForm: false, formHasSecret: false }, null],
    [{ label: "PayPal", submitsForm: false, formHasSecret: false }, null],
    [{ label: "Search", submitsForm: true, formHasSecret: false }, null],
    [
      {
        label: "How to send money abroad without fees: a complete guide",
        submitsForm: false,
        formHasSecret: false,
      },
      null,
    ],
  ] as const)("classifies %o as %s", (target, kind) => {
    expect(sensitiveClickKind(target)).toBe(kind);
  });
});

describe("blockedSiteFor", () => {
  const blocked = ["chase.com", "https://www.paypal.com/", " mail.google.com "];

  it.each([
    ["https://chase.com/login", "chase.com"],
    ["https://secure.chase.com/x", "chase.com"],
    ["https://www.paypal.com/signin", "paypal.com"],
    ["https://mail.google.com/mail/u/0", "mail.google.com"],
    ["https://docs.google.com/", null],
    ["https://notchase.com/", null],
    ["about:blank", null],
  ] as const)("%s is blocked by %s", (url, site) => {
    expect(blockedSiteFor(url, blocked)).toBe(site);
  });
});

describe("claimCursorSlot", () => {
  const busy = Array.from({ length: 10 }, (_, index) => `thread-${index}`);

  it("hands out ten slots first come first served, and keeps a thread's own slot", () => {
    const slots = new Set<string>();
    const active = new Set([...busy, "late"]);
    for (const threadId of busy) {
      expect(claimCursorSlot({ slots, threadId, activeTurnThreadIds: active })).toBe(true);
    }
    expect(claimCursorSlot({ slots, threadId: "late", activeTurnThreadIds: active })).toBe(false);
    expect(claimCursorSlot({ slots, threadId: "thread-3", activeTurnThreadIds: active })).toBe(
      true,
    );
    expect(slots.size).toBe(10);
  });

  it("frees the slots of threads whose turn ended", () => {
    const slots = new Set(busy);
    const active = new Set([...busy.slice(1), "late"]);
    expect(claimCursorSlot({ slots, threadId: "late", activeTurnThreadIds: active })).toBe(true);
    expect(slots.has("thread-0")).toBe(false);
  });
});
