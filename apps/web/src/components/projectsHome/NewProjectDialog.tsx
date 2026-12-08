import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { canCreateProjectInEnvironment } from "@t3tools/client-runtime/operations/projects";
import { derivePhysicalProjectKey } from "@t3tools/client-runtime/state/project-grouping";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { FileIcon, FolderOpenIcon, PaperclipIcon, XIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { create } from "zustand";

import { openCommandPalette } from "../../commandPaletteBus";
import { useEnvironments } from "../../state/environments";
import { waitForProject } from "../../state/entities";
import { projectEnvironment } from "../../state/projects";
import { useAtomCommand } from "../../state/use-atom-command";
import { resolveEnvironmentOptionLabel } from "../BranchToolbar.logic";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { MAX_PROJECT_UPLOAD_BYTES } from "./projectUploads.logic";
import { useUploadProjectFiles } from "./useUploadProjectFiles";

const useDialogOpen = create<{ open: boolean }>(() => ({ open: false }));

/** Opens the Claude-style new project dialog: a name, instructions and files, kept on a server. */
export function openNewProjectDialog(): void {
  useDialogOpen.setState({ open: true });
}

const close = () => useDialogOpen.setState({ open: false });

/** Hosted once at the root, so the sidebar, Projects page and empty states can open it. */
export function NewProjectDialogHost() {
  const open = useDialogOpen((state) => state.open);
  return open ? <NewProjectDialog /> : null;
}

function useProjectServers() {
  const { environments } = useEnvironments();
  return environments
    .filter(
      (environment) =>
        canCreateProjectInEnvironment(environment.connection.phase) &&
        environment.serverConfig?.newProjectsRoot !== undefined,
    )
    .map((environment) => {
      const isPrimary = environment.entry.target._tag === "PrimaryConnectionTarget";
      return {
        environmentId: environment.environmentId,
        isPrimary,
        root: environment.serverConfig?.newProjectsRoot ?? "",
        label: resolveEnvironmentOptionLabel({
          isPrimary,
          environmentId: environment.environmentId,
          runtimeLabel: environment.label,
        }),
      };
    })
    .toSorted((left, right) =>
      left.isPrimary === right.isPrimary
        ? left.label.localeCompare(right.label)
        : left.isPrimary
          ? -1
          : 1,
    );
}

const fileKey = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${Number((bytes / (1024 * 1024)).toFixed(1))} MB`;
}

function NewProjectDialog() {
  const id = useId();
  const navigate = useNavigate();
  const servers = useProjectServers();
  const [picked, setPicked] = useState<EnvironmentId | null>(null);
  const server = servers.find((option) => option.environmentId === picked) ?? servers[0] ?? null;
  const canCreate = useAtomValue(
    projectEnvironment.createNew.permissionAtom(server?.environmentId ?? null),
  );
  const canWrite = useAtomValue(
    projectEnvironment.writeFile.permissionAtom(server?.environmentId ?? null),
  );
  const createNew = useAtomCommand(projectEnvironment.createNew, { reportFailure: false });
  const { upload, writeInstructions } = useUploadProjectFiles();
  const fileInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [files, setFiles] = useState<ReadonlyArray<File>>([]);
  const [creating, setCreating] = useState(false);

  const addFiles = (list: FileList | null) => {
    if (list === null) return;
    // The FileList empties when the input is reset, so copy it before the state update runs.
    const added = Array.from(list);
    setFiles((current) => {
      const keys = new Set(current.map(fileKey));
      return [...current, ...added.filter((file) => !keys.has(fileKey(file)))];
    });
  };

  const submit = async () => {
    const trimmed = name.trim();
    if (trimmed === "" || server === null || creating) return;
    setCreating(true);
    const created = await createNew({
      environmentId: server.environmentId,
      input: { name: trimmed },
    });
    if (created._tag === "Failure") {
      setCreating(false);
      const error = squashAtomCommandFailure(created);
      toastManager.add({
        type: "error",
        title: "Could not create the project",
        description: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    const { projectId, workspaceRoot } = created.value;
    const environmentId = server.environmentId;
    if (instructions.trim() !== "") {
      const saved = await writeInstructions({ environmentId, cwd: workspaceRoot, instructions });
      if (!saved) {
        toastManager.add({
          type: "error",
          title: "Instructions didn't save",
          description: "Add them again from the project page.",
        });
      }
    }
    if (files.length > 0) {
      await upload({ environmentId, cwd: workspaceRoot, files });
    }
    const project = await waitForProject(scopeProjectRef(environmentId, projectId)).catch(
      () => null,
    );
    close();
    await navigate({
      to: "/overview",
      search: project === null ? {} : { project: derivePhysicalProjectKey(project) },
    });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !creating) close();
      }}
    >
      <DialogPopup className="sm:max-w-lg">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>
              Give it a name, tell your agents what it's about, and add files they can read. It
              lives on the server, so every device and agent connected to it can use it.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel>
            {server === null ? (
              <p className="text-sm text-muted-foreground">
                Connect to a server that can store projects first.
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                <Label className="flex flex-col items-stretch" htmlFor={`${id}-name`}>
                  Name
                  <Input
                    id={`${id}-name`}
                    autoFocus
                    required
                    maxLength={200}
                    value={name}
                    placeholder="Name your project"
                    onChange={(event) => setName(event.target.value)}
                  />
                </Label>
                <Label className="flex flex-col items-stretch" htmlFor={`${id}-instructions`}>
                  Instructions
                  <Textarea
                    id={`${id}-instructions`}
                    rows={5}
                    value={instructions}
                    placeholder="What should every agent in this project know? Goals, tone, rules to follow…"
                    onChange={(event) => setInstructions(event.target.value)}
                  />
                </Label>
                <div
                  className="flex flex-col gap-2"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    addFiles(event.dataTransfer.files);
                  }}
                >
                  <div className="flex items-center gap-2">
                    <span className="flex-1 text-sm font-medium">Files</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => fileInput.current?.click()}
                    >
                      <PaperclipIcon aria-hidden />
                      Add files
                    </Button>
                    <input
                      ref={fileInput}
                      type="file"
                      multiple
                      hidden
                      aria-label="Choose files to add"
                      onChange={(event) => {
                        addFiles(event.target.files);
                        event.target.value = "";
                      }}
                    />
                  </div>
                  {files.length === 0 ? (
                    <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
                      Drop documents, PDFs, images or code here. Up to{" "}
                      {formatSize(MAX_PROJECT_UPLOAD_BYTES)} each.
                    </p>
                  ) : (
                    <ul className="divide-y rounded-lg border text-sm">
                      {files.map((file) => (
                        <li key={fileKey(file)} className="flex items-center gap-2 py-1 ps-3 pe-1">
                          <FileIcon
                            aria-hidden
                            className="size-3.5 shrink-0 text-muted-foreground"
                          />
                          <span className="min-w-0 flex-1 truncate">{file.name}</span>
                          <span
                            className={
                              file.size > MAX_PROJECT_UPLOAD_BYTES
                                ? "text-xs text-destructive-foreground"
                                : "text-xs text-muted-foreground"
                            }
                          >
                            {formatSize(file.size)}
                          </span>
                          <Button
                            type="button"
                            variant="ghost-muted"
                            size="icon-xs"
                            aria-label={`Remove ${file.name}`}
                            onClick={() =>
                              setFiles((current) => current.filter((other) => other !== file))
                            }
                          >
                            <XIcon aria-hidden />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {servers.length > 1 ? (
                  <Label className="flex flex-col items-stretch" htmlFor={`${id}-server`}>
                    Stored on
                    <Select
                      value={server.environmentId}
                      onValueChange={(value) => {
                        if (value !== null) setPicked(value);
                      }}
                    >
                      <SelectTrigger id={`${id}-server`}>
                        <SelectValue>
                          {(value: EnvironmentId) =>
                            servers.find((option) => option.environmentId === value)?.label
                          }
                        </SelectValue>
                      </SelectTrigger>
                      <SelectPopup>
                        {servers.map((option) => (
                          <SelectItem key={option.environmentId} value={option.environmentId}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectPopup>
                    </Select>
                  </Label>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Saved on {server.label} in {server.root}.
                </p>
              </div>
            )}
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="ghost-muted"
              className="sm:me-auto"
              disabled={creating}
              onClick={() => {
                close();
                openCommandPalette({ open: "add-project" });
              }}
            >
              <FolderOpenIcon aria-hidden />
              Use a folder or repo
            </Button>
            <Button type="button" variant="outline" disabled={creating} onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                server === null ||
                !canCreate ||
                (!canWrite && (files.length > 0 || instructions.trim() !== "")) ||
                name.trim() === "" ||
                creating
              }
            >
              {creating ? "Creating…" : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
