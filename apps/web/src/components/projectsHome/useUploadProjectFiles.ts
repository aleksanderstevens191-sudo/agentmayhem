import type { EnvironmentId } from "@t3tools/contracts";

import { appAtomRegistry } from "../../rpc/atomRegistry";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { toastManager } from "../ui/toast";
import { bytesToBase64, MAX_PROJECT_UPLOAD_BYTES, projectUploadName } from "./projectUploads.logic";

const INSTRUCTIONS_FILE = "AGENTS.md";
const CLAUDE_FILE = "CLAUDE.md";

/** The project folder's top level with sizes and edit times, for the Context tab. */
export function projectFolderDetailsAtom(environmentId: EnvironmentId, cwd: string) {
  return projectEnvironment.listEntries({
    environmentId,
    input: { cwd, directoryPath: "", details: true },
  });
}

/** Writes uploaded files to the top of a project folder on its environment. */
export function useUploadProjectFiles() {
  const writeFile = useAtomCommand(projectEnvironment.writeFile, { reportFailure: false });

  const upload = async (input: {
    readonly environmentId: EnvironmentId;
    readonly cwd: string;
    readonly files: ReadonlyArray<File>;
  }): Promise<number> => {
    const failed: string[] = [];
    let uploaded = 0;
    for (const file of input.files) {
      if (file.size > MAX_PROJECT_UPLOAD_BYTES) {
        failed.push(`${file.name} is over 10 MB`);
        continue;
      }
      const result = await writeFile({
        environmentId: input.environmentId,
        input: {
          cwd: input.cwd,
          relativePath: projectUploadName(file.name),
          contents: bytesToBase64(new Uint8Array(await file.arrayBuffer())),
          encoding: "base64",
          onExists: "rename",
        },
      });
      if (result._tag === "Failure") failed.push(file.name);
      else uploaded++;
    }
    if (uploaded > 0) {
      appAtomRegistry.refresh(
        projectEnvironment.listEntries({
          environmentId: input.environmentId,
          input: { cwd: input.cwd },
        }),
      );
      appAtomRegistry.refresh(projectFolderDetailsAtom(input.environmentId, input.cwd));
    }
    if (failed.length > 0) {
      toastManager.add({
        type: "error",
        title:
          failed.length === 1 ? "A file didn't upload" : `${failed.length} files didn't upload`,
        description: failed.join(", "),
      });
    }
    return uploaded;
  };

  /** Saves AGENTS.md, plus the CLAUDE.md that imports it, in a new project folder. */
  const writeInstructions = async (input: {
    readonly environmentId: EnvironmentId;
    readonly cwd: string;
    readonly instructions: string;
  }): Promise<boolean> => {
    for (const [relativePath, contents] of [
      [INSTRUCTIONS_FILE, `${input.instructions.trim()}\n`],
      [CLAUDE_FILE, `@${INSTRUCTIONS_FILE}\n`],
    ] as const) {
      const result = await writeFile({
        environmentId: input.environmentId,
        input: { cwd: input.cwd, relativePath, contents },
      });
      if (result._tag === "Failure") return false;
    }
    return true;
  };

  return { upload, writeInstructions };
}
