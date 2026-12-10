import type { EnvironmentId } from "@t3tools/contracts";
import { AsyncResult } from "effect/reactivity";
import { useRef } from "react";

import { Textarea } from "../ui/textarea";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { searchableSetting } from "./settingsSearch";
import { INSTRUCTIONS_FILE, useProjectInstructionsFile } from "./useProjectInstructionsFile";

/** Edits the instructions file every agent in the checkout reads. */
export function ProjectInstructionsSettings({
  environmentId,
  cwd,
}: {
  environmentId: EnvironmentId;
  cwd: string;
}) {
  const {
    file,
    instructions: saved,
    tooLong,
    canWrite,
    saveInstructions,
  } = useProjectInstructionsFile(environmentId, cwd);
  const edited = useRef(false);

  return (
    <SettingsSection id="project-instructions" title="Instructions">
      <SettingsRow
        {...searchableSetting("project-instructions")}
        description={
          tooLong
            ? `${INSTRUCTIONS_FILE} is too long to edit here. Open it from the project's files instead.`
            : `What every agent in this project should know. Saved as ${INSTRUCTIONS_FILE} in ${cwd}.`
        }
      >
        <div className="mt-3 max-w-2xl pb-3.5">
          <Textarea
            key={`${environmentId}:${cwd}:${saved}`}
            aria-label="Project instructions"
            rows={6}
            disabled={!canWrite || tooLong || !AsyncResult.isSuccess(file)}
            defaultValue={saved.trimEnd()}
            placeholder={
              AsyncResult.isFailure(file)
                ? "Could not read the instructions file."
                : "You are helping me study biology. Explain terms the first time you use them."
            }
            onChange={() => {
              edited.current = true;
            }}
            onBlur={(event) => {
              const value = event.target.value;
              const changed = edited.current && value.trim() !== saved.trim();
              edited.current = false;
              if (changed) void saveInstructions(value);
            }}
          />
        </div>
      </SettingsRow>
    </SettingsSection>
  );
}
