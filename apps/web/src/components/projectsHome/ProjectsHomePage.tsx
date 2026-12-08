import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { clampManagedRuntimeMode, PROJECT_CHAT_TAG } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import {
  FileIcon,
  FolderIcon,
  MessagesSquareIcon,
  PaperclipIcon,
  PlusIcon,
  PlugIcon,
  SendIcon,
  SettingsIcon,
  SquarePenIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { newMessageId, newThreadId } from "../../lib/utils";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import { cn } from "../../lib/utils";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useEnvironmentProviders } from "../../state/environments";
import { useQuietThreadShells } from "../../state/entities";
import { useManagedPolicy } from "../../state/managedPolicy";
import { projectEnvironment } from "../../state/projects";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { useProjectEntriesQuery } from "../files/projectFilesQueryState";
import { openUseInAnotherApp } from "../mcp/UseInAnotherAppDialog";
import { ProjectFavicon } from "../ProjectFavicon";
import { ProjectInstructionsSettings } from "../settings/ProjectInstructionsSettings";
import { scheduledTaskDefaultModel } from "../settings/scheduledTasksSettings.logic";
import { resolveThreadStatusPill } from "../Sidebar.logic";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { derivePhysicalProjectKey } from "@t3tools/client-runtime/state/project-grouping";
import { openNewProjectDialog } from "./NewProjectDialog";
import { useUploadProjectFiles } from "./useUploadProjectFiles";
import {
  OUTSIDE_AGENT_APPS,
  resolveAgentReadiness,
  selectProjectThreads,
  sortProjectAgents,
  splitProjectChat,
} from "./ProjectsHome.logic";

const MAX_FILES = 40;

export function ProjectsHomePage({ selectedKey }: { readonly selectedKey: string | undefined }) {
  const navigate = useNavigate();
  const groups = useSidebarProjectGroups().filter((group) => !group.archived);
  const threads = useQuietThreadShells();
  // A project made from New project arrives by its physical key, before grouping catches up.
  const selected =
    groups.find((group) => group.projectKey === selectedKey) ??
    groups.find((group) =>
      group.memberProjects.some((member) => derivePhysicalProjectKey(member) === selectedKey),
    ) ??
    groups[0] ??
    null;

  return (
    <AppRouteModal label="Projects">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 shrink-0 items-center gap-1 border-b ps-5 pe-2">
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">Projects</h1>
          <Button size="xs" variant="outline" onClick={openNewProjectDialog}>
            <PlusIcon aria-hidden />
            New project
          </Button>
          <AppRouteModalClose />
        </header>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav
            aria-label="Projects"
            className="flex shrink-0 gap-1 overflow-x-auto border-b p-2 sm:w-60 sm:flex-col sm:overflow-y-auto sm:border-e sm:border-b-0"
          >
            {groups.length === 0 ? (
              <p className="p-2 text-sm text-muted-foreground">
                No projects yet. Make one with New project.
              </p>
            ) : null}
            {groups.map((group) => {
              const count = selectProjectThreads(group.memberProjectRefs, threads).length;
              const active = group.projectKey === selected?.projectKey;
              return (
                <button
                  key={group.projectKey}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() =>
                    void navigate({
                      to: "/overview",
                      search: { project: group.projectKey },
                      replace: true,
                    })
                  }
                  className={cn(
                    "flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    active && "bg-accent font-medium",
                  )}
                >
                  <ProjectFavicon project={group} className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{group.displayName}</span>
                  {count > 0 ? (
                    <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
                  ) : null}
                </button>
              );
            })}
          </nav>
          <ScrollArea className="min-h-0 flex-1">
            {selected ? (
              <ProjectDetail key={selected.projectKey} group={selected} threads={threads} />
            ) : null}
          </ScrollArea>
        </div>
      </div>
    </AppRouteModal>
  );
}

function ProjectDetail({
  group,
  threads,
}: {
  readonly group: SidebarProjectSnapshot;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const navigate = useNavigate();
  const { handleNewThread } = useHandleNewThread();
  const {
    chat,
    workers,
    others: projectThreads,
  } = splitProjectChat(selectProjectThreads(group.memberProjectRefs, threads));
  const working = projectThreads.filter(
    (thread) => resolveThreadStatusPill({ thread })?.label === "Working",
  ).length;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-5 pt-6 pb-12 sm:px-8">
      <div className="flex flex-wrap items-start gap-3">
        <ProjectFavicon project={group} className="mt-1 size-6 shrink-0" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold">{group.displayName}</h2>
          <p className="truncate text-xs text-muted-foreground">{group.workspaceRoot}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              void navigate({
                to: "/projects/$projectKey",
                params: { projectKey: group.projectKey },
              })
            }
          >
            <SettingsIcon aria-hidden />
            Settings
          </Button>
          <Button
            size="sm"
            onClick={() => void handleNewThread(scopeProjectRef(group.environmentId, group.id))}
          >
            <SquarePenIcon aria-hidden />
            New thread
          </Button>
        </div>
      </div>

      <ProjectChatSection group={group} chat={chat} workers={workers} />

      <Section
        title="Threads"
        detail={
          working > 0
            ? `${working} working now · ${projectThreads.length} total`
            : `${projectThreads.length} total`
        }
      >
        {projectThreads.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No threads yet. Start one, or start several to run them side by side.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {projectThreads.map((thread) => (
              <ThreadRow key={`${thread.environmentId}:${thread.id}`} thread={thread} />
            ))}
          </ul>
        )}
      </Section>

      <ProjectInstructionsSettings environmentId={group.environmentId} cwd={group.workspaceRoot} />

      <AgentsSection group={group} />

      <FilesSection group={group} />
    </div>
  );
}

function Section({
  title,
  detail,
  action,
  onDropFiles,
  children,
}: {
  readonly title: string;
  readonly detail?: string;
  readonly action?: React.ReactNode;
  readonly onDropFiles?: (files: FileList) => void;
  readonly children: React.ReactNode;
}) {
  return (
    <section
      className="flex flex-col gap-3"
      onDragOver={onDropFiles ? (event) => event.preventDefault() : undefined}
      onDrop={
        onDropFiles
          ? (event) => {
              event.preventDefault();
              onDropFiles(event.dataTransfer.files);
            }
          : undefined
      }
    >
      <div className="flex items-baseline gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {detail ? (
          <span className="min-w-0 flex-1 text-xs text-muted-foreground">{detail}</span>
        ) : null}
        {action}
      </div>
      {children}
    </section>
  );
}

function ProjectChatSection({
  group,
  chat,
  workers,
}: {
  readonly group: SidebarProjectSnapshot;
  readonly chat: EnvironmentThreadShell | null;
  readonly workers: ReadonlyArray<EnvironmentThreadShell>;
}) {
  return (
    <Section
      title="Project chat"
      detail="Ask here and a coordinator splits the work across your agents, then reports back."
    >
      {chat === null ? (
        <StartProjectChat group={group} />
      ) : (
        <ul className="divide-y rounded-lg border">
          <ThreadRow thread={chat} icon={<MessagesSquareIcon aria-hidden className="size-4" />} />
          {workers.map((worker) => (
            <ThreadRow
              key={`${worker.environmentId}:${worker.id}`}
              thread={worker}
              detail={worker.modelSelection.model}
              indent
            />
          ))}
        </ul>
      )}
    </Section>
  );
}

function StartProjectChat({ group }: { readonly group: SidebarProjectSnapshot }) {
  const navigate = useNavigate();
  const settings = useEnvironmentSettings(group.environmentId);
  const providers = useEnvironmentProviders().get(group.environmentId) ?? [];
  const managedPolicy = useManagedPolicy(group.environmentId);
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const modelSelection = scheduledTaskDefaultModel(
    settings,
    group,
    providerInstanceEntriesFor(providers, settings, group.id),
  );
  // The coordinator starts workers without stopping to ask, as a scheduled task does.
  const runtimeMode = clampManagedRuntimeMode(managedPolicy, "full-access") ?? "approval-required";

  const send = async () => {
    const message = text.trim();
    if (message === "" || modelSelection === null || sending) return;
    setSending(true);
    const threadId = newThreadId();
    const createdAt = new Date().toISOString();
    const result = await startTurn({
      environmentId: group.environmentId,
      input: {
        threadId,
        message: { messageId: newMessageId(), role: "user", text: message, attachments: [] },
        modelSelection,
        runtimeMode,
        interactionMode: "default",
        bootstrap: {
          createThread: {
            projectId: group.id,
            title: "Project chat",
            modelSelection,
            runtimeMode,
            interactionMode: "default",
            branch: null,
            worktreePath: null,
            tags: [PROJECT_CHAT_TAG],
            createdAt,
          },
        },
        createdAt,
      },
    });
    setSending(false);
    if (result._tag === "Failure") {
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: "Couldn't start the project chat",
        description: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    await navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(group.environmentId, threadId)),
    });
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void send();
          }
        }}
        placeholder="What should this project get done?"
        aria-label="Message the project coordinator"
      />
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {modelSelection === null
            ? "Set up an agent first."
            : `Coordinator runs on ${modelSelection.model}. Each worker gets the agent that fits.`}
        </span>
        <Button
          type="submit"
          size="sm"
          disabled={text.trim() === "" || modelSelection === null || sending}
        >
          <SendIcon aria-hidden />
          Start
        </Button>
      </div>
    </form>
  );
}

function ThreadRow({
  thread,
  icon,
  detail,
  indent = false,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly icon?: React.ReactNode;
  readonly detail?: string;
  readonly indent?: boolean;
}) {
  const navigate = useNavigate();
  const pill = resolveThreadStatusPill({ thread });
  return (
    <li>
      <button
        type="button"
        onClick={() =>
          void navigate({
            to: "/$environmentId/$threadId",
            params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
          })
        }
        className={cn(
          "flex w-full items-center gap-3 px-3 py-2 text-left text-sm outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          indent && "ps-9",
        )}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{thread.title || "Untitled thread"}</span>
        {detail ? (
          <span className="max-w-40 shrink-0 truncate text-xs text-muted-foreground">{detail}</span>
        ) : null}
        {pill ? (
          <span className={cn("flex shrink-0 items-center gap-1.5 text-xs", pill.colorClass)}>
            <span className={cn("size-1.5 rounded-full", pill.dotClass)} />
            {pill.label}
          </span>
        ) : null}
        <span className="w-16 shrink-0 text-right text-xs text-muted-foreground">
          {formatRelativeTimeLabel(thread.updatedAt)}
        </span>
      </button>
    </li>
  );
}

function AgentsSection({ group }: { readonly group: SidebarProjectSnapshot }) {
  const navigate = useNavigate();
  const providers = sortProjectAgents(useEnvironmentProviders().get(group.environmentId) ?? []);
  return (
    <Section title="Agents" detail="Pick one from the model menu when you start a thread.">
      <ul className="divide-y rounded-lg border">
        {providers.map((provider) => {
          const name = resolveProviderInstanceDisplayName(provider);
          const ready = resolveAgentReadiness(provider) === "ready";
          return (
            <li key={provider.instanceId} className="flex items-center gap-3 px-3 py-2 text-sm">
              <ProviderInstanceIcon
                driverKind={provider.driver}
                displayName={name}
                iconClassName="size-4"
              />
              <span className="min-w-0 flex-1 truncate">{name}</span>
              {ready ? (
                <span className="text-xs text-success-foreground">Ready</span>
              ) : (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() =>
                    void navigate({
                      to: "/settings/providers",
                      search: {
                        environmentId: group.environmentId,
                        instanceId: provider.instanceId,
                      },
                    })
                  }
                >
                  Set up
                </Button>
              )}
            </li>
          );
        })}
        <li className="flex items-center gap-3 px-3 py-2 text-sm">
          <PlugIcon aria-hidden className="size-4 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            {OUTSIDE_AGENT_APPS.join(", ")}
            <span className="block text-xs text-muted-foreground">
              These apps connect to AgentMayhem and can read, start and message its threads.
            </span>
          </span>
          <Button
            variant="outline"
            size="xs"
            onClick={() => openUseInAnotherApp(group.environmentId)}
          >
            Connect
          </Button>
        </li>
        <li className="flex items-center gap-3 px-3 py-2 text-sm">
          <span className="min-w-0 flex-1 text-muted-foreground">
            More agents, such as Grok Build or Muse Code
          </span>
          <Button
            variant="ghost-muted"
            size="xs"
            onClick={() =>
              void navigate({
                to: "/settings/providers",
                search: { environmentId: group.environmentId },
              })
            }
          >
            Add agent
          </Button>
        </li>
      </ul>
    </Section>
  );
}

function FilesSection({ group }: { readonly group: SidebarProjectSnapshot }) {
  const entries = useProjectEntriesQuery(group.environmentId, group.workspaceRoot);
  const { upload } = useUploadProjectFiles();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const canWrite = useAtomValue(projectEnvironment.writeFile.permissionAtom(group.environmentId));
  const addFiles = async (list: FileList | null) => {
    if (!canWrite || list === null || list.length === 0) return;
    setUploading(true);
    await upload({
      environmentId: group.environmentId,
      cwd: group.workspaceRoot,
      files: Array.from(list),
    });
    setUploading(false);
  };
  const topLevel = (entries.data?.entries ?? [])
    .filter((entry) => !entry.ignored && !entry.path.includes("/"))
    .toSorted((a, b) =>
      a.kind === b.kind ? a.path.localeCompare(b.path) : a.kind === "directory" ? -1 : 1,
    );
  return (
    <Section
      title="Files"
      detail="What agents in this project can see. Drop files here to add them."
      action={
        <>
          <Button
            variant="outline"
            size="xs"
            disabled={!canWrite || uploading}
            onClick={() => fileInput.current?.click()}
          >
            <PaperclipIcon aria-hidden />
            {uploading ? "Adding…" : "Add files"}
          </Button>
          <input
            ref={fileInput}
            type="file"
            multiple
            hidden
            aria-label="Choose files to add"
            onChange={(event) => {
              void addFiles(event.target.files);
              event.target.value = "";
            }}
          />
        </>
      }
      onDropFiles={(list) => void addFiles(list)}
    >
      {entries.error ? (
        <p className="text-sm text-muted-foreground">{entries.error}</p>
      ) : topLevel.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {entries.isPending ? "Loading files…" : "This project folder is empty."}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-4 gap-y-1 rounded-lg border p-3 text-sm sm:grid-cols-2">
          {topLevel.slice(0, MAX_FILES).map((entry) => (
            <li key={entry.path} className="flex min-w-0 items-center gap-2">
              {entry.kind === "directory" ? (
                <FolderIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <FileIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="truncate">{entry.path}</span>
            </li>
          ))}
          {topLevel.length > MAX_FILES ? (
            <li className="text-xs text-muted-foreground">
              and {topLevel.length - MAX_FILES} more
            </li>
          ) : null}
        </ul>
      )}
    </Section>
  );
}
