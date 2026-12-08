// @effect-diagnostics nodeBuiltinImport:off -- Runs the swap script against a scratch directory.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { describe, expect, it } from "vite-plus/test";

import { SWAP_SCRIPT } from "./MacSelfInstall.ts";

function runSwap(options: { readonly withNewApp: boolean }) {
  const root = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "agentmayhem-swap-"));
  const app = NodePath.join(root, "AgentMayhem.app");
  const staging = NodePath.join(root, ".AgentMayhem-update-x");
  const newApp = NodePath.join(staging, "new", "AgentMayhem.app");
  NodeFS.mkdirSync(app);
  NodeFS.writeFileSync(NodePath.join(app, "version"), "old");
  NodeFS.mkdirSync(NodePath.join(staging, "new"), { recursive: true });
  if (options.withNewApp) {
    NodeFS.mkdirSync(newApp);
    NodeFS.writeFileSync(NodePath.join(newApp, "version"), "new");
  }
  // A PID that has already exited, so the script does not wait. `open` and `xattr` may be
  // missing off macOS; the script ignores their failures.
  const exited = NodeChildProcess.execFileSync("bash", ["-c", "true & echo $!"], {
    encoding: "utf8",
  }).trim();
  try {
    NodeChildProcess.execFileSync(
      "bash",
      ["-c", SWAP_SCRIPT, "swap", exited, newApp, app, staging],
      {
        stdio: "ignore",
      },
    );
  } catch {}
  const result = {
    version: NodeFS.readFileSync(NodePath.join(app, "version"), "utf8"),
    stagingLeft: NodeFS.existsSync(staging),
  };
  NodeFS.rmSync(root, { recursive: true, force: true });
  return result;
}

describe("MacSelfInstall swap script", () => {
  it("replaces the app and removes the staging folder", () => {
    expect(runSwap({ withNewApp: true })).toEqual({ version: "new", stagingLeft: false });
  });

  it("puts the old app back when the new one cannot be moved in", () => {
    expect(runSwap({ withNewApp: false })).toEqual({ version: "old", stagingLeft: false });
  });
});
