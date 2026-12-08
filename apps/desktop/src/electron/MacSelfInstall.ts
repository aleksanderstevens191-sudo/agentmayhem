// @effect-diagnostics nodeBuiltinImport:off -- Runs codesign, ditto and a detached swap script.
/**
 * Installs a downloaded macOS update without Squirrel.Mac. Squirrel only accepts a new build
 * whose signature satisfies the running app's designated requirement, which an ad-hoc signature
 * pins to one exact build, so ad-hoc signed builds (no Apple Developer ID) swap the bundle
 * themselves after quitting.
 */
import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

const execFile = NodeUtil.promisify(NodeChildProcess.execFile);

/** The running app's bundle when it is ad-hoc signed, otherwise null. */
export async function adHocSignedBundle(executablePath: string): Promise<string | null> {
  // .../X.app/Contents/MacOS/X
  const bundle = NodePath.resolve(executablePath, "../../..");
  if (!bundle.endsWith(".app")) return null;
  // codesign prints the details to stderr.
  const { stderr } = await execFile("codesign", ["-dv", bundle]);
  return /^Signature=adhoc$/m.test(stderr) ? bundle : null;
}

function bundleLocationProblem(bundle: string): string | null {
  if (bundle.includes("/AppTranslocation/") || bundle.startsWith("/Volumes/")) {
    return "Drag AgentMayhem into your Applications folder and open it from there to install updates.";
  }
  return null;
}

// Waits for the app to quit, swaps the bundle (putting the old one back if that fails), clears
// the download quarantine so Gatekeeper does not block the new build, and reopens the app.
export const SWAP_SCRIPT = `
pid="$1"; new_app="$2"; app="$3"; staging="$4"
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i + 1)); [ "$i" -gt 600 ] && exit 1
  sleep 0.2
done
if mv "$app" "$staging/previous.app"; then
  mv "$new_app" "$app" || mv "$staging/previous.app" "$app"
fi
xattr -dr com.apple.quarantine "$app" 2>/dev/null
rm -rf "$staging"
open "$app"
`;

/**
 * Unpacks the update next to the running app and starts the script that swaps it in once this
 * process exits. Throws, leaving the app untouched, when the update cannot be installed.
 */
export async function stageMacSelfInstall(input: {
  readonly zipPath: string;
  readonly bundle: string;
  readonly pid: number;
}): Promise<void> {
  const locationProblem = bundleLocationProblem(input.bundle);
  if (locationProblem !== null) throw new Error(locationProblem);
  const parent = NodePath.dirname(input.bundle);
  await NodeFSP.access(parent, NodeFSP.constants.W_OK).catch(() => {
    throw new Error(`AgentMayhem cannot replace itself in ${parent}. Download the new version.`);
  });
  // Staging beside the bundle keeps the swap a same-volume rename.
  const staging = await NodeFSP.mkdtemp(NodePath.join(parent, ".AgentMayhem-update-"));
  try {
    const unpacked = NodePath.join(staging, "new");
    await execFile("ditto", ["-x", "-k", input.zipPath, unpacked]);
    const appName = (await NodeFSP.readdir(unpacked)).find((name) => name.endsWith(".app"));
    if (appName === undefined) throw new Error("The downloaded update has no app in it.");
    const newApp = NodePath.join(unpacked, appName);
    await execFile("codesign", ["--verify", "--deep", "--strict", newApp]);
    NodeChildProcess.spawn(
      "/bin/bash",
      ["-c", SWAP_SCRIPT, "swap", String(input.pid), newApp, input.bundle, staging],
      { detached: true, stdio: "ignore" },
    ).unref();
  } catch (error) {
    await NodeFSP.rm(staging, { recursive: true, force: true });
    throw error;
  }
}
