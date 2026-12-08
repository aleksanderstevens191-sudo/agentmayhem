import { describe, expect, it } from "@effect/vitest";

import {
  blockedSiteFor,
  cursorLimitReached,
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

describe("cursorLimitReached", () => {
  const busy = Array.from({ length: 10 }, (_, index) => `thread-${index}`);

  it("refuses an eleventh thread while ten drive browsers in a turn", () => {
    expect(
      cursorLimitReached({
        threadId: "new",
        agentTabThreadIds: [...busy, busy[0]!],
        activeTurnThreadIds: new Set(busy),
      }),
    ).toBe(true);
  });

  it("lets a thread that already drives a browser open more tabs", () => {
    expect(
      cursorLimitReached({
        threadId: "thread-3",
        agentTabThreadIds: busy,
        activeTurnThreadIds: new Set(busy),
      }),
    ).toBe(false);
  });

  it("does not count tabs whose threads have finished their turn", () => {
    expect(
      cursorLimitReached({
        threadId: "new",
        agentTabThreadIds: busy,
        activeTurnThreadIds: new Set(busy.slice(1)),
      }),
    ).toBe(false);
  });
});
