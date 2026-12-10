import { useAtomValue } from "@effect/atom-react";
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveProviderInstanceDisplayName } from "@t3tools/client-runtime/state/provider-instance-display";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  clampManagedRuntimeMode,
  PROJECT_CHAT_TAG,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { AsyncResult } from "effect/reactivity";
import {
  BookOpenIcon,
  FileIcon,
  FileTextIcon,
  FolderIcon,
  ListIcon,
  MessagesSquareIcon,
  PinIcon,
  PinOffIcon,
  PlusIcon,
  PlugIcon,
  SendIcon,
  SettingsIcon,
  SquarePenIcon,
  XIcon,
} from "lucide-react";
import { useRef, useState } from "react";

import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useEnvironmentSettings } from "../../hooks/useSettings";
import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import { formatBytes } from "../../lib/formatBytes";
import { cn, newMessageId, newThreadId } from "../../lib/utils";
import { providerInstanceEntriesFor } from "../../providerInstances";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { useEnvironmentProviders } from "../../state/environments";
import { useQuietThreadShells } from "../../state/entities";
import { useManagedPolicy } from "../../state/managedPolicy";
import { projectEnvironment } from "../../state/projects";
import { threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { openUseInAnotherApp } from "../mcp/UseInAnotherAppDialog";
import { ProjectFavicon } from "../ProjectFavicon";
import { ProjectInstructionsSettings } from "../settings/ProjectInstructionsSettings";
import { scheduledTaskDefaultModel } from "../settings/scheduledTasksSettings.logic";
import {
  INSTRUCTIONS_FILE,
  useProjectInstructionsFile,
} from "../settings/useProjectInstructionsFile";
import { resolveThreadStatusPill } from "../Sidebar.logic";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import {
  describeProjectThread,
  OUTSIDE_AGENT_APPS,
  resolveAgentReadiness,
  resolveProjectThreadGroup,
  selectProjectThreads,
  sortProjectAgents,
  sortProjectFiles,
  splitProjectChat,
  type ProjectFileSort,
  type ProjectThreadGroup,
} from "./ProjectsHome.logic";
import { projectFolderDetailsAtom, useUploadProjectFiles } from "./useUploadProjectFiles";

const MAX_FILES = 40;

type ProjectTab = "threads" | "context";

export function ProjectDetail({
  group,
  threads,
}: {
  readonly group: SidebarProjectSnapshot;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
}) {
  const navigate = useNavigate();
  const { handleNewThread } = useHandleNewThread();
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-5 pt-6 pb-12 sm:px-8">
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

      <ProjectOverviewTabs group={group} threads={threads} layout="page" />
    </div>
  );
}

/** Threads and Context for one project, as a page section or the thread's side panel. */
function ProjectOverviewTabs({
  group,
  threads,
  layout,
}: {
  readonly group: SidebarProjectSnapshot;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly layout: "page" | "panel";
}) {
  const [tab, setTab] = useState<ProjectTab>("threads");
  const openTab = (next: ProjectTab) => {
    if (next === "context") {
      appAtomRegistry.refresh(projectFolderDetailsAtom(group.environmentId, group.workspaceRoot));
    }
    setTab(next);
  };
  return (
    <div className="flex flex-col gap-6">
      <ToggleGroup
        aria-label="Project view"
        value={[tab]}
        onValueChange={(next) => {
          const value = next[0];
          if (value === "threads" || value === "context") openTab(value);
        }}
      >
        <Toggle value="threads">
          <ListIcon aria-hidden />
          Threads
        </Toggle>
        <Toggle value="context">
          <BookOpenIcon aria-hidden />
          Context
        </Toggle>
      </ToggleGroup>
      {tab === "threads" ? (
        <ThreadsTab
          group={group}
          threads={threads}
          layout={layout}
          onViewFiles={() => openTab("context")}
        />
      ) : (
        <ContextTab group={group} />
      )}
    </div>
  );
}

const THREAD_GROUPS: ReadonlyArray<{
  readonly group: ProjectThreadGroup;
  readonly label: string;
  readonly open: boolean;
}> = [
  { group: "needs-you", label: "Needs you", open: true },
  { group: "working", label: "Working", open: true },
  { group: "idle", label: "Idle", open: true },
  { group: "resolved", label: "Resolved", open: false },
];

function ThreadsTab({
  group,
  threads,
  layout,
  onViewFiles,
}: {
  readonly group: SidebarProjectSnapshot;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly layout: "page" | "panel";
  readonly onViewFiles: () => void;
}) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<ReadonlySet<ProjectThreadGroup>>(
    () => new Set(THREAD_GROUPS.filter((entry) => !entry.open).map((entry) => entry.group)),
  );
  const {
    chat,
    workers,
    others: rest,
  } = splitProjectChat(selectProjectThreads(group.memberProjectRefs, threads));
  // Beside the project chat, its workers are just the project's threads.
  const others = layout === "panel" ? [...workers, ...rest] : rest;
  const needle = query.trim().toLowerCase();
  const grouped = new Map<ProjectThreadGroup, EnvironmentThreadShell[]>();
  for (const thread of others) {
    if (needle !== "" && !thread.title.toLowerCase().includes(needle)) continue;
    const key = resolveProjectThreadGroup({
      statusLabel: resolveThreadStatusPill({ thread })?.label ?? null,
      settledOverride: thread.settledOverride,
    });
    grouped.set(key, [...(grouped.get(key) ?? []), thread]);
  }

  return (
    <div className="flex flex-col gap-6">
      <Input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search threads"
        aria-label="Search threads"
      />

      <RecentFiles group={group} limit={layout === "panel" ? 2 : 4} onViewAll={onViewFiles} />

      {layout === "page" ? (
        <ProjectChatSection group={group} chat={chat} workers={workers} />
      ) : null}

      <section className="flex flex-col gap-2">
        {layout === "page" ? <h3 className="text-sm font-semibold">Threads</h3> : null}
        {others.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No threads yet. Start one, or start several to run them side by side.
          </p>
        ) : grouped.size === 0 ? (
          <p className="text-sm text-muted-foreground">No threads match “{query.trim()}”.</p>
        ) : null}
        {THREAD_GROUPS.map(({ group: key, label }) => {
          const rows = grouped.get(key) ?? [];
          if (rows.length === 0) return null;
          const expanded = needle !== "" || !collapsed.has(key);
          return (
            <div key={key} className="flex flex-col">
              <CollapsibleSectionHeader
                expanded={expanded}
                accessory={<span className="text-xs tabular-nums">{rows.length}</span>}
                onClick={() =>
                  setCollapsed((current) => {
                    const next = new Set(current);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  })
                }
              >
                {label}
              </CollapsibleSectionHeader>
              {expanded ? (
                <ul className="flex flex-col">
                  {rows.map((thread) => (
                    <ThreadRow
                      key={`${thread.environmentId}:${thread.id}`}
                      thread={thread}
                      summary
                    />
                  ))}
                </ul>
              ) : null}
            </div>
          );
        })}
      </section>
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
              if (event.dataTransfer.files.length === 0) return;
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
  summary = false,
}: {
  readonly thread: EnvironmentThreadShell;
  readonly icon?: React.ReactNode;
  readonly detail?: string;
  readonly indent?: boolean;
  readonly summary?: boolean;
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
          "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm outline-none hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          indent && "ps-9",
        )}
      >
        {icon}
        <span className="min-w-0 flex-1">
          <span className="block truncate">{thread.title || "Untitled thread"}</span>
          {summary ? (
            <span className="block truncate text-xs text-muted-foreground">
              {describeProjectThread({
                statusLabel: pill?.label ?? null,
                latestRunStatus: thread.latestRun?.status ?? null,
                lastError: thread.source.lastError ?? null,
                goalObjective: thread.goal?.objective ?? null,
                model: thread.modelSelection.model,
              })}
            </span>
          ) : null}
        </span>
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

const PIN_DRAG_TYPE = "application/x-agentmayhem-project-path";

function useProjectFolderDetails(group: SidebarProjectSnapshot) {
  const result = useAtomValue(projectFolderDetailsAtom(group.environmentId, group.workspaceRoot));
  const entries = AsyncResult.isSuccess(result)
    ? result.value.entries.filter((entry) => !entry.ignored && !entry.path.startsWith("."))
    : [];
  return { entries, pending: AsyncResult.isInitial(result), failed: AsyncResult.isFailure(result) };
}

function RecentFiles({
  group,
  limit,
  onViewAll,
}: {
  readonly limit: number;
  readonly group: SidebarProjectSnapshot;
  readonly onViewAll: () => void;
}) {
  const { entries } = useProjectFolderDetails(group);
  const recent = sortProjectFiles(
    entries.filter((entry) => entry.kind === "file"),
    "edited",
  ).slice(0, limit);
  if (recent.length === 0) return null;
  return (
    <Section title="Recent files" detail="What you and your agents changed last.">
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${limit + 1}, minmax(0, 1fr))` }}
      >
        {recent.map((entry) => (
          <div
            key={entry.path}
            className="flex min-w-0 flex-col gap-2 rounded-lg border bg-card p-3 text-sm"
          >
            <FileTextIcon aria-hidden className="size-5 text-muted-foreground" />
            <span className="truncate font-medium">{entry.path}</span>
            <span className="text-xs text-muted-foreground">
              {entry.modifiedAt ? formatRelativeTimeLabel(entry.modifiedAt) : ""}
            </span>
          </div>
        ))}
        <Button variant="outline" className="h-auto min-h-20" onClick={onViewAll}>
          View all
        </Button>
      </div>
    </Section>
  );
}

function ContextTab({ group }: { readonly group: SidebarProjectSnapshot }) {
  return (
    <div className="flex flex-col gap-8">
      <ProjectInstructionsSettings environmentId={group.environmentId} cwd={group.workspaceRoot} />
      <ProjectFilesSection group={group} />
      <AgentsSection group={group} />
    </div>
  );
}

function ProjectFilesSection({ group }: { readonly group: SidebarProjectSnapshot }) {
  const { entries, pending, failed } = useProjectFolderDetails(group);
  const {
    pinned,
    pin: pinFile,
    unpin: unpinFile,
    canWrite: canPin,
  } = useProjectInstructionsFile(group.environmentId, group.workspaceRoot);
  const { upload } = useUploadProjectFiles();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [sort, setSort] = useState<ProjectFileSort>("edited");
  const [query, setQuery] = useState("");
  const [dropActive, setDropActive] = useState(false);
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
  const pin = (path: string) => {
    if (!pinned.includes(path)) void pinFile(path);
  };
  const unpin = (path: string) => void unpinFile(path);
  const needle = query.trim().toLowerCase();
  const visible = sortProjectFiles(
    entries.filter(
      (entry) =>
        entry.path !== INSTRUCTIONS_FILE &&
        entry.path !== "CLAUDE.md" &&
        (needle === "" || entry.path.toLowerCase().includes(needle)),
    ),
    sort,
  );

  return (
    <>
      <Section title="Pinned" detail="Every agent in this project reads these before it starts.">
        <div
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes(PIN_DRAG_TYPE)) return;
            event.preventDefault();
            setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={(event) => {
            setDropActive(false);
            const path = event.dataTransfer.getData(PIN_DRAG_TYPE);
            if (path === "") return;
            event.preventDefault();
            pin(path);
          }}
          className={cn(
            "rounded-lg border border-dashed p-3 text-sm",
            dropActive && "border-primary bg-accent/50",
          )}
        >
          {pinned.length === 0 ? (
            <p className="py-3 text-center text-muted-foreground">
              Drag a file here, or use its pin button, to pin it.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {pinned.map((path) => (
                <li
                  key={path}
                  className="flex min-w-0 items-center gap-1.5 rounded-md border bg-card py-1 ps-2 pe-1"
                >
                  <PinIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="truncate">{path}</span>
                  <Button
                    variant="ghost-muted"
                    size="icon-xs"
                    aria-label={`Unpin ${path}`}
                    disabled={!canPin}
                    onClick={() => unpin(path)}
                  >
                    <XIcon aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      <Section
        title="Files"
        detail="Everything agents in this project can see. Drop files here to add them."
        action={
          <>
            <Input
              size="sm"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search files"
              aria-label="Search files"
              className="w-40"
            />
            <Button
              variant="outline"
              size="xs"
              disabled={!canWrite || uploading}
              onClick={() => fileInput.current?.click()}
            >
              <PlusIcon aria-hidden />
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
        {failed ? (
          <p className="text-sm text-muted-foreground">Couldn't read this project's folder.</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {pending
              ? "Loading files…"
              : needle === ""
                ? "No files yet. Add some, or ask an agent to make them."
                : `No files match “${query.trim()}”.`}
          </p>
        ) : (
          <div className="flex flex-col">
            <div className="flex items-center gap-3 border-b px-3 pb-2 text-xs text-muted-foreground">
              <button
                type="button"
                className={cn("flex-1 text-left", sort === "name" && "text-foreground")}
                onClick={() => setSort("name")}
              >
                Name{sort === "name" ? " ↓" : ""}
              </button>
              <button
                type="button"
                className={cn("w-24 text-left", sort === "edited" && "text-foreground")}
                onClick={() => setSort("edited")}
              >
                Edited{sort === "edited" ? " ↓" : ""}
              </button>
              <span className="w-7" />
            </div>
            <ul className="divide-y">
              {visible.slice(0, MAX_FILES).map((entry) => {
                const isPinned = pinned.includes(entry.path);
                return (
                  <li
                    key={entry.path}
                    draggable={entry.kind === "file"}
                    onDragStart={(event) => {
                      event.dataTransfer.setData(PIN_DRAG_TYPE, entry.path);
                      event.dataTransfer.effectAllowed = "link";
                    }}
                    className="flex items-center gap-3 px-3 py-2 text-sm"
                  >
                    {entry.kind === "directory" ? (
                      <FolderIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                    ) : (
                      <FileIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{entry.path}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {describeProjectFile(entry)}
                      </span>
                    </span>
                    <span className="w-24 shrink-0 text-xs text-muted-foreground">
                      {entry.modifiedAt ? formatRelativeTimeLabel(entry.modifiedAt) : ""}
                    </span>
                    {entry.kind === "file" ? (
                      <Button
                        variant="ghost-muted"
                        size="icon-xs"
                        aria-label={isPinned ? `Unpin ${entry.path}` : `Pin ${entry.path}`}
                        aria-pressed={isPinned}
                        disabled={!canPin}
                        onClick={() => (isPinned ? unpin(entry.path) : pin(entry.path))}
                      >
                        {isPinned ? <PinOffIcon aria-hidden /> : <PinIcon aria-hidden />}
                      </Button>
                    ) : (
                      <span className="w-7" />
                    )}
                  </li>
                );
              })}
              {visible.length > MAX_FILES ? (
                <li className="px-3 py-2 text-xs text-muted-foreground">
                  and {visible.length - MAX_FILES} more
                </li>
              ) : null}
            </ul>
          </div>
        )}
      </Section>
    </>
  );
}

function describeProjectFile(entry: {
  readonly path: string;
  readonly kind: "file" | "directory";
  readonly sizeBytes?: number | undefined;
}): string {
  if (entry.kind === "directory") return "Folder";
  const dot = entry.path.lastIndexOf(".");
  const type = dot > 0 ? entry.path.slice(dot + 1).toUpperCase() : "File";
  return entry.sizeBytes === undefined ? type : `${type} · ${formatBytes(entry.sizeBytes)}`;
}

/** The thread's project as a side panel: its other threads, files and instructions. */
export function ProjectPanel({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const threads = useQuietThreadShells();
  const groups = useSidebarProjectGroups();
  const thread = threads.find(
    (entry) => entry.environmentId === threadRef.environmentId && entry.id === threadRef.threadId,
  );
  const logical =
    thread === undefined
      ? undefined
      : groups.find((entry) =>
          entry.memberProjectRefs.some(
            (ref) =>
              ref.environmentId === thread.environmentId && ref.projectId === thread.projectId,
          ),
        );
  const member = logical?.memberProjects.find(
    (entry) => entry.environmentId === thread?.environmentId && entry.id === thread?.projectId,
  );
  // Files, pins and uploads belong to this thread's own copy of a grouped project.
  const group =
    logical === undefined || member === undefined
      ? logical
      : {
          ...logical,
          environmentId: member.environmentId,
          id: member.id,
          workspaceRoot: member.workspaceRoot,
        };
  return (
    <ScrollArea className="h-full min-h-0">
      {group === undefined ? (
        <p className="p-4 text-sm text-muted-foreground">This thread isn't in a project.</p>
      ) : (
        <div className="flex flex-col gap-4 p-4">
          <ProjectOverviewTabs
            key={group.projectKey}
            group={group}
            threads={threads}
            layout="panel"
          />
        </div>
      )}
    </ScrollArea>
  );
}
