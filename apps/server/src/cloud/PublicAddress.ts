import type { EnvironmentPublicAddress } from "@t3tools/contracts";
import * as HostProcess from "@t3tools/shared/HostProcess";
import * as NetService from "@t3tools/shared/Net";
import {
  disableTailscaleFunnel,
  ensureTailscaleFunnel,
  readTailscaleFunnelUrl,
  readTailscaleServeRootHolder,
  TAILSCALE_FUNNEL_PORT,
  type TailscaleCommandError,
  type TailscaleStatusParseError,
} from "@t3tools/tailscale";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { HttpServer } from "effect/http";
import { ChildProcessSpawner } from "effect/process";

import * as ManagedLimits from "../policy/managedLimits.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { loopbackUrlHostForAddress } from "../startupAccess.ts";

/**
 * This environment's public https address through Tailscale Funnel, so apps that run in the
 * cloud reach it without T3 Connect. Funnel keeps its route across restarts.
 */
export class PublicAddress extends Context.Service<
  PublicAddress,
  {
    readonly read: Effect.Effect<EnvironmentPublicAddress>;
    readonly set: (enabled: boolean) => Effect.Effect<EnvironmentPublicAddress>;
  }
>()("t3/cloud/PublicAddress") {}

const unavailable = (
  error: TailscaleCommandError | TailscaleStatusParseError,
): EnvironmentPublicAddress => ({
  status: "unavailable",
  reason:
    error._tag === "TailscaleCommandSpawnError"
      ? "not-installed"
      : error._tag === "TailscaleCommandExitError" &&
          (error.stderrDiagnostic === "not-logged-in" || error.stderrDiagnostic === "not-running")
        ? "signed-out"
        : "failed",
});

const make = Effect.gen(function* () {
  const httpServer = yield* HttpServer.HttpServer;
  const policy = yield* ManagedPolicy.ManagedPolicy;
  const context = Context.make(
    ChildProcessSpawner.ChildProcessSpawner,
    yield* ChildProcessSpawner.ChildProcessSpawner,
  ).pipe(
    Context.add(HostProcess.Platform, yield* HostProcess.Platform),
    Context.add(NetService.NetService, yield* NetService.NetService),
  );
  const address = httpServer.address;
  const target =
    typeof address === "string" || !("port" in address)
      ? null
      : {
          host: loopbackUrlHostForAddress(address).replace(/^\[|\]$/gu, ""),
          port: address.port,
        };

  const read: Effect.Effect<EnvironmentPublicAddress> =
    target === null
      ? Effect.succeed({ status: "unavailable", reason: "failed" })
      : readTailscaleFunnelUrl(target).pipe(
          Effect.map((url): EnvironmentPublicAddress =>
            url === null ? { status: "off" } : { status: "on", url },
          ),
          Effect.catch((error) => Effect.succeed(unavailable(error))),
          Effect.provideContext(context),
        );

  const turnOn = Effect.fn("PublicAddress.turnOn")(function* (target: {
    readonly host: string;
    readonly port: number;
  }) {
    // Funnel takes over the port's root route, which may be another server's or app's.
    const holder = yield* readTailscaleServeRootHolder(TAILSCALE_FUNNEL_PORT, target);
    if (holder === "other") {
      return { status: "unavailable", reason: "failed" } satisfies EnvironmentPublicAddress;
    }
    const approval = yield* ensureTailscaleFunnel({
      localPort: target.port,
      localHost: target.host,
    });
    return approval === null
      ? yield* read
      : ({ status: "approve", url: approval } satisfies EnvironmentPublicAddress);
  });

  const set = Effect.fn("PublicAddress.set")(function* (enabled: boolean) {
    if (target === null) return yield* read;
    const current = yield* read;
    if (enabled) {
      if (current.status === "on") return current;
      // Funnel is a way in for remote clients, which the organization's policy can rule out.
      if (!ManagedLimits.allowsRemoteClients(policy)) {
        return { status: "unavailable", reason: "policy" } satisfies EnvironmentPublicAddress;
      }
      return yield* turnOn(target).pipe(
        Effect.catch((error) => Effect.succeed(unavailable(error))),
        Effect.provideContext(context),
      );
    }
    // Only a route to this server goes; another app's stays.
    if (current.status !== "on") return current;
    return yield* disableTailscaleFunnel.pipe(
      Effect.andThen(read),
      Effect.catch((error) => Effect.succeed(unavailable(error))),
      Effect.provideContext(context),
    );
  });

  return PublicAddress.of({ read, set });
});

export const layer = Layer.effect(PublicAddress, make);
