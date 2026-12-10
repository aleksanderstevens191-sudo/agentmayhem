import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { useAtomQueryRunner } from "../../state/use-atom-query-runner";
import { joinPinnedFiles, splitPinnedFiles } from "./projectPins.logic";

// Most agents read AGENTS.md; Claude Code reads CLAUDE.md, which can import it.
export const INSTRUCTIONS_FILE = "AGENTS.md";
const CLAUDE_FILE = "CLAUDE.md";

/** The project's AGENTS.md as instructions plus pinned files, and the writes that keep both. */
export function useProjectInstructionsFile(environmentId: EnvironmentId, cwd: string) {
  const file = useAtomValue(
    projectEnvironment.readFile({
      environmentId,
      input: { cwd, relativePath: INSTRUCTIONS_FILE, allowMissing: true },
    }),
  );
  const canWrite = useAtomValue(projectEnvironment.writeFile.permissionAtom(environmentId));
  const writeFile = useAtomCommand(projectEnvironment.writeFile, "Save project instructions");
  const readFile = useAtomQueryRunner(projectEnvironment.readFile, {
    reportFailure: false,
    refresh: true,
  });

  const loaded = AsyncResult.isSuccess(file) ? file.value : undefined;
  const { instructions, pinned } = splitPinnedFiles(
    loaded === undefined || loaded.exists === false ? "" : loaded.contents,
  );
  const tooLong = loaded?.truncated === true;
  const ready = canWrite && !tooLong && loaded !== undefined;

  const readInput = { cwd, relativePath: INSTRUCTIONS_FILE, allowMissing: true } as const;
  // Each change merges into the file as it is now, so a pin and an edit never undo each other.
  const update = async (
    change: (current: ReturnType<typeof splitPinnedFiles>) => string,
  ): Promise<void> => {
    const latest = await readFile({ environmentId, input: readInput });
    if (latest._tag === "Failure" || latest.value.truncated === true) return;
    const contents = change(
      splitPinnedFiles(latest.value.exists === false ? "" : latest.value.contents),
    );
    const written = await writeFile({
      environmentId,
      input: { cwd, relativePath: INSTRUCTIONS_FILE, contents },
    });
    appAtomRegistry.refresh(projectEnvironment.readFile({ environmentId, input: readInput }));
    if (written._tag === "Failure" || !contents) return;
    const claude = await readFile({
      environmentId,
      input: { cwd, relativePath: CLAUDE_FILE, allowMissing: true },
    });
    if (claude._tag === "Success" && claude.value.exists === false) {
      await writeFile({
        environmentId,
        input: { cwd, relativePath: CLAUDE_FILE, contents: `@${INSTRUCTIONS_FILE}\n` },
      });
    }
  };

  return {
    file,
    instructions,
    pinned,
    tooLong,
    canWrite,
    saveInstructions: (next: string) =>
      ready ? update((current) => joinPinnedFiles(next, current.pinned)) : Promise.resolve(),
    pin: (path: string) =>
      ready
        ? update((current) => joinPinnedFiles(current.instructions, [...current.pinned, path]))
        : Promise.resolve(),
    unpin: (path: string) =>
      ready
        ? update((current) =>
            joinPinnedFiles(
              current.instructions,
              current.pinned.filter((entry) => entry !== path),
            ),
          )
        : Promise.resolve(),
  };
}
