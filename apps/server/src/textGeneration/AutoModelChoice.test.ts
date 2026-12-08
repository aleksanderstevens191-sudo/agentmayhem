import {
  ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerProviderModel,
} from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { autoModelCandidates, resolveAutoModelReply } from "./AutoModelChoice.ts";

const model = (slug: string, extra: Partial<ServerProviderModel> = {}): ServerProviderModel => ({
  slug,
  name: slug,
  isCustom: false,
  capabilities: {
    optionDescriptors: [
      {
        id: "effort",
        label: "Effort",
        type: "select",
        options: [
          { id: "low", label: "Low" },
          { id: "high", label: "High" },
        ],
      },
    ],
  },
  ...extra,
});

const provider = (id: string, extra: Partial<ServerProvider> = {}): ServerProvider => ({
  instanceId: ProviderInstanceId.make(id),
  driver: ProviderDriverKind.make("claudeAgent"),
  displayName: id,
  enabled: true,
  installed: true,
  version: "1.0.0",
  status: "ready",
  auth: { status: "authenticated" },
  checkedAt: "2026-12-08T00:00:00.000Z",
  models: [model(`${id}-model`)],
  slashCommands: [],
  skills: [],
  ...extra,
});

describe("autoModelCandidates", () => {
  it("offers only usable models on ready, signed-in providers", () => {
    const candidates = autoModelCandidates(
      [
        provider("ready", {
          models: [
            model("current"),
            model("old", { isLegacy: true }),
            model("limited"),
            model("plain", { capabilities: null }),
          ],
        }),
        provider("off", { enabled: false }),
        provider("signedOut", { auth: { status: "unauthenticated" } }),
        provider("broken", { status: "error" }),
        provider("gone", { availability: "unavailable" }),
      ],
      (_provider, slug) => slug !== "limited",
    );

    expect(candidates).toEqual([
      {
        id: "1",
        label: "ready: current",
        selection: { instanceId: "ready", model: "current" },
        effort: { optionId: "effort", values: ["low", "high"] },
      },
      {
        id: "2",
        label: "ready: plain",
        selection: { instanceId: "ready", model: "plain" },
        effort: null,
      },
    ]);
  });
});

describe("resolveAutoModelReply", () => {
  const candidates = autoModelCandidates(
    [provider("a"), provider("b", { models: [model("b-model", { capabilities: null })] })],
    () => true,
  );

  it("selects the named model and effort", () => {
    expect(resolveAutoModelReply({ model: " 1 ", effort: "high" }, candidates)).toEqual({
      instanceId: "a",
      model: "a-model",
      options: [{ id: "effort", value: "high" }],
    });
  });

  it("drops an effort the model does not offer", () => {
    expect(resolveAutoModelReply({ model: "1", effort: "max" }, candidates)).toEqual({
      instanceId: "a",
      model: "a-model",
    });
    expect(resolveAutoModelReply({ model: "2", effort: "high" }, candidates)).toEqual({
      instanceId: "b",
      model: "b-model",
    });
  });

  it("returns null for a number that is not a candidate", () => {
    expect(resolveAutoModelReply({ model: "9", effort: "" }, candidates)).toBeNull();
  });
});
