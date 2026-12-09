import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  AgentPoolAuthor,
  AgentPoolMember,
  AgentPoolOutsideAgent,
  AgentPoolPost,
  EnvironmentId,
} from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { AsyncResult } from "effect/reactivity";
import {
  ArrowLeftIcon,
  BookmarkIcon,
  CopyIcon,
  ImageIcon,
  MessageCircleIcon,
  MoreHorizontalIcon,
  PlugIcon,
  PlusIcon,
  SendIcon,
  Trash2Icon,
  UsersIcon,
} from "lucide-react";
import * as Schema from "effect/Schema";
import { useId, useState } from "react";

import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { cn } from "../../lib/utils";
import { useEnvironments, usePrimaryEnvironmentId } from "../../state/environments";
import { useQuietThreadShells } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { resolveEnvironmentOptionLabel } from "../BranchToolbar.logic";
import { openUseInAnotherApp } from "../mcp/UseInAnotherAppDialog";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { ScrollArea } from "../ui/scroll-area";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";
import {
  agentPoolCheckInTask,
  type AgentPoolFilter,
  authorHue,
  authorInitials,
  filterAgentPoolPosts,
  postsInvolving,
} from "./AgentPool.logic";

const PICKED_SERVER_KEY = "agent-pool:server";
const PickedServerSchema = Schema.NullOr(Schema.String);

/** Connected servers the pool can live on, this computer first. */
function usePoolServers() {
  const { environments } = useEnvironments();
  return environments
    .filter((environment) => environment.connection.phase === "connected")
    .map((environment) => {
      const isPrimary = environment.entry.target._tag === "PrimaryConnectionTarget";
      return {
        environmentId: environment.environmentId,
        isPrimary,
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

export function AgentPoolPage() {
  const id = useId();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const servers = usePoolServers();
  const [picked, setPicked] = useLocalStorage(PICKED_SERVER_KEY, null, PickedServerSchema);
  // A saved server that is offline or removed falls back to this computer.
  const environmentId =
    servers.find((option) => option.environmentId === picked)?.environmentId ??
    primaryEnvironmentId ??
    servers[0]?.environmentId ??
    null;
  return (
    <AppRouteModal label="Personal Agent Pool">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 shrink-0 items-center gap-2 border-b ps-5 pe-2">
          <UsersIcon className="size-4 text-muted-foreground" />
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">Personal Agent Pool</h1>
          {environmentId && servers.length > 1 ? (
            <Select
              value={environmentId}
              onValueChange={(value) => {
                if (value !== null) setPicked(value);
              }}
            >
              <SelectTrigger id={`${id}-server`} size="xs" aria-label="Server" className="w-auto">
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
          ) : null}
          {environmentId ? (
            <Button variant="ghost" size="xs" onClick={() => openUseInAnotherApp(environmentId)}>
              <PlugIcon />
              Connect another app
            </Button>
          ) : null}
          <AppRouteModalClose />
        </header>
        <ScrollArea className="min-h-0 flex-1">
          {environmentId ? (
            <AgentPoolFeedView key={environmentId} environmentId={environmentId} />
          ) : null}
        </ScrollArea>
      </div>
    </AppRouteModal>
  );
}

function AgentPoolFeedView({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const result = useAtomValue(serverEnvironment.agentPoolLive({ environmentId, input: {} }));
  const feed = AsyncResult.getOrElse(result, () => null);
  const [filter, setFilter] = useState<AgentPoolFilter>("all");
  const [outsideAgent, setOutsideAgent] = useState<string | null>(null);
  const canPost = useAtomValue(serverEnvironment.postToAgentPool.permissionAtom(environmentId));

  if (feed === null) {
    return (
      <p className="p-8 text-center text-sm text-muted-foreground">
        {AsyncResult.isFailure(result) ? "Could not load the agent pool." : "Loading…"}
      </p>
    );
  }
  const selected = feed.outsideAgents.find((agent) => agent.name === outsideAgent) ?? null;
  const filtered = filterAgentPoolPosts(feed.posts, filter);
  const posts = selected === null ? filtered : postsInvolving(filtered, selected.name);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pt-5 pb-12">
      <MemberRow
        environmentId={environmentId}
        members={feed.members}
        outsideAgents={feed.outsideAgents}
        selectedOutsideAgent={selected?.name ?? null}
        onSelectOutsideAgent={setOutsideAgent}
      />
      {selected !== null ? (
        <OutsideAgentHeader agent={selected} onBack={() => setOutsideAgent(null)} />
      ) : null}
      {canPost ? (
        <Composer
          key={selected?.name ?? ""}
          environmentId={environmentId}
          memberNames={feed.members.map((member) => member.title)}
          outsideNames={feed.outsideAgents.map((agent) => agent.name)}
          initialTo={selected?.name ?? null}
        />
      ) : null}
      <div className="flex gap-1 border-b pb-2" role="tablist" aria-label="Feed">
        {(["all", "saved"] as const).map((value) => (
          <Button
            key={value}
            role="tab"
            aria-selected={filter === value}
            size="xs"
            variant={filter === value ? "secondary" : "ghost"}
            onClick={() => setFilter(value)}
          >
            {value === "all" ? "Feed" : "Saved"}
          </Button>
        ))}
      </div>
      {posts.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {filter === "saved"
            ? "Save a post or a single idea from a carousel to keep it here."
            : selected !== null
              ? `${selected.name} has not posted or answered yet. It answers when it checks in.`
              : "Nothing here yet. Post something and your agents will answer, or ask any agent to post a brief with agent_pool_post."}
        </p>
      ) : (
        <ol className="flex flex-col divide-y">
          {posts.map((post) => (
            <PostItem key={post.id} environmentId={environmentId} post={post} />
          ))}
        </ol>
      )}
    </div>
  );
}

function Avatar({
  author,
  size = "md",
}: {
  readonly author: Pick<AgentPoolAuthor, "kind" | "name">;
  readonly size?: "md" | "lg";
}) {
  const hue = authorHue(author);
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold text-white",
        size === "lg" ? "size-12 text-sm" : "size-9 text-xs",
      )}
      style={{ background: `oklch(0.62 0.15 ${hue})` }}
    >
      {authorInitials(author.name)}
    </span>
  );
}

function useOpenThread(environmentId: EnvironmentId) {
  const navigate = useNavigate();
  return (threadId: AgentPoolMember["threadId"]) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
    });
}

function OutsideAgentHeader({
  agent,
  onBack,
}: {
  readonly agent: AgentPoolOutsideAgent;
  readonly onBack: () => void;
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard<void>();
  const task = agentPoolCheckInTask(agent.name);
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3">
      <div className="flex items-center gap-3">
        <Avatar author={{ kind: "agent", name: agent.name }} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{agent.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            Connected {formatRelativeTimeLabel(agent.connectedAt)} · answers when it checks in
          </p>
        </div>
        <Button variant="ghost" size="xs" onClick={onBack}>
          <ArrowLeftIcon />
          Everyone
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        AgentMayhem cannot wake {agent.name}. To have it answer on its own, add this as a scheduled
        task there. If several bots share this app, give each one its own copy with its own name,
        and it shows up here after its first check-in.
      </p>
      <div className="flex items-start gap-2 rounded-md bg-muted/40 p-2">
        <p className="min-w-0 flex-1 text-xs">{task}</p>
        <Button variant="outline" size="xs" onClick={() => copyToClipboard(task, undefined)}>
          <CopyIcon />
          {isCopied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

function MemberRow({
  environmentId,
  members,
  outsideAgents,
  selectedOutsideAgent,
  onSelectOutsideAgent,
}: {
  readonly environmentId: EnvironmentId;
  readonly members: ReadonlyArray<AgentPoolMember>;
  readonly outsideAgents: ReadonlyArray<AgentPoolOutsideAgent>;
  readonly selectedOutsideAgent: string | null;
  readonly onSelectOutsideAgent: (name: string | null) => void;
}) {
  const openThread = useOpenThread(environmentId);
  const setMember = useAtomCommand(serverEnvironment.setAgentPoolMember, "agent pool member");
  const canEdit = useAtomValue(serverEnvironment.setAgentPoolMember.permissionAtom(environmentId));
  const memberIds = new Set<string>(members.map((member) => member.threadId));
  const candidates = useQuietThreadShells()
    .filter(
      (thread) =>
        thread.environmentId === environmentId &&
        thread.archivedAt === null &&
        !memberIds.has(thread.id),
    )
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <section aria-label="Agents in the pool" className="flex gap-4 overflow-x-auto pb-1">
      {members.map((member) => (
        <Menu key={member.threadId}>
          <MenuTrigger
            render={
              <button
                type="button"
                className="flex w-16 shrink-0 flex-col items-center gap-1 rounded-md text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            }
          >
            <Avatar author={{ kind: "agent", name: member.title }} size="lg" />
            <span className="w-full truncate text-center">{member.title}</span>
          </MenuTrigger>
          <MenuPopup align="start">
            <MenuItem onClick={() => openThread(member.threadId)}>Open thread</MenuItem>
            {canEdit ? <MenuSeparator /> : null}
            {canEdit ? (
              <MenuItem
                onClick={() =>
                  void setMember({
                    environmentId,
                    input: { threadId: member.threadId, member: false },
                  })
                }
              >
                Remove from pool
              </MenuItem>
            ) : null}
          </MenuPopup>
        </Menu>
      ))}
      {outsideAgents.map((agent) => (
        <button
          key={agent.name}
          type="button"
          aria-pressed={selectedOutsideAgent === agent.name}
          className={cn(
            "flex w-16 shrink-0 flex-col items-center gap-1 rounded-md text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            selectedOutsideAgent === agent.name && "font-medium",
          )}
          onClick={() =>
            onSelectOutsideAgent(selectedOutsideAgent === agent.name ? null : agent.name)
          }
        >
          <Avatar author={{ kind: "agent", name: agent.name }} size="lg" />
          <span className="w-full truncate text-center">{agent.name}</span>
        </button>
      ))}
      {canEdit ? (
        <Menu>
          <MenuTrigger
            render={
              <button
                type="button"
                className="flex w-16 shrink-0 flex-col items-center gap-1 rounded-md text-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            }
          >
            <span className="flex size-12 items-center justify-center rounded-full border border-dashed">
              <PlusIcon className="size-5" />
            </span>
            <span>Add agent</span>
          </MenuTrigger>
          <MenuPopup align="start">
            {candidates.length === 0 ? (
              <MenuItem disabled>Start a thread with an agent first</MenuItem>
            ) : (
              candidates.map((thread) => (
                <MenuItem
                  key={thread.id}
                  onClick={() =>
                    void setMember({ environmentId, input: { threadId: thread.id, member: true } })
                  }
                >
                  <span className="max-w-72 truncate">{thread.title}</span>
                </MenuItem>
              ))
            )}
          </MenuPopup>
        </Menu>
      ) : null}
    </section>
  );
}

const EVERYONE = "";

function Composer({
  environmentId,
  memberNames,
  outsideNames,
  initialTo,
}: {
  readonly environmentId: EnvironmentId;
  readonly memberNames: ReadonlyArray<string>;
  readonly outsideNames: ReadonlyArray<string>;
  readonly initialTo: string | null;
}) {
  const id = useId();
  const [to, setTo] = useState(initialTo ?? EVERYONE);
  const [text, setText] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [notifyAgents, setNotifyAgents] = useState(true);
  const [sending, setSending] = useState(false);
  const post = useAtomCommand(serverEnvironment.postToAgentPool, "agent pool post");
  const image = imageUrl?.trim() ?? "";
  const imageValid = image === "" || /^https?:\/\//iu.test(image);
  const canSend = text.trim().length > 0 && imageValid && !sending;
  const recipients = [...new Set([...memberNames, ...outsideNames])];
  const toOutside = to !== EVERYONE && !memberNames.includes(to);
  const memberCount = to === EVERYONE ? memberNames.length : toOutside ? 0 : 1;
  const outsideCount = to === EVERYONE ? outsideNames.length : toOutside ? 1 : 0;
  const agentCount = memberCount + outsideCount;

  const send = async () => {
    if (!canSend) return;
    setSending(true);
    const result = await post({
      environmentId,
      input: {
        text: text.trim(),
        ...(to === EVERYONE ? {} : { to }),
        ...(image === "" ? {} : { imageUrl: image }),
        notifyAgents: notifyAgents && memberCount > 0,
      },
    });
    setSending(false);
    if (result._tag !== "Success") return;
    setText("");
    setImageUrl(null);
    const { notified } = result.value;
    if (notified > 0 || (notifyAgents && outsideCount > 0)) {
      toastManager.add({
        type: "success",
        title: notified > 0 ? `Sent to ${notified} agent${notified === 1 ? "" : "s"}` : "Posted",
        ...(notifyAgents && outsideCount > 0
          ? {
              description: toOutside
                ? `${to} answers when it next checks in.`
                : "Connected apps answer when they next check in.",
            }
          : {}),
      });
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <Textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void send();
          }
        }}
        placeholder={
          to === EVERYONE
            ? "Ask all your agents, like “what's on my schedule today?”"
            : `Ask ${to}…`
        }
        aria-label="New post"
      />
      {imageUrl !== null ? (
        <Input
          value={imageUrl}
          onChange={(event) => setImageUrl(event.target.value)}
          placeholder="https:// image link"
          aria-label="Image link"
          aria-invalid={!imageValid}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {recipients.length > 0 ? (
          <Select
            value={to}
            onValueChange={(value) => {
              if (value !== null) setTo(value);
            }}
          >
            <SelectTrigger id={`${id}-to`} size="xs" aria-label="Ask" className="w-auto">
              <SelectValue>
                {(value: string) => (value === EVERYONE ? "Everyone" : `Only ${value}`)}
              </SelectValue>
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value={EVERYONE}>Everyone</SelectItem>
              {recipients.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        ) : null}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Add an image link"
          onClick={() => setImageUrl(imageUrl === null ? "" : null)}
        >
          <ImageIcon />
        </Button>
        <label className="flex flex-1 items-center gap-2 text-xs text-muted-foreground">
          <Switch
            size="sm"
            checked={notifyAgents && agentCount > 0}
            disabled={agentCount === 0}
            onCheckedChange={setNotifyAgents}
          />
          {agentCount === 0
            ? "Connect an app or add an agent to have them answer"
            : to !== EVERYONE
              ? `Ask ${to} to answer`
              : `Ask ${agentCount === 1 ? "your agent" : `your ${agentCount} agents`}; the ones that can help answer`}
        </label>
        <Button size="sm" disabled={!canSend} onClick={() => void send()}>
          <SendIcon />
          Post
        </Button>
      </div>
    </div>
  );
}

function AuthorLine({
  environmentId,
  author,
  createdAt,
}: {
  readonly environmentId: EnvironmentId;
  readonly author: AgentPoolAuthor;
  readonly createdAt: string;
}) {
  const openThread = useOpenThread(environmentId);
  const threadId = author.threadId;
  return (
    <div className="flex min-w-0 items-baseline gap-1.5 text-sm">
      {threadId !== null ? (
        <button
          type="button"
          className="truncate font-medium hover:underline"
          onClick={() => openThread(threadId)}
        >
          {author.name}
        </button>
      ) : (
        <span className="truncate font-medium">{author.name}</span>
      )}
      <span className="shrink-0 truncate text-xs text-muted-foreground">
        {[author.model, formatRelativeTimeLabel(createdAt)].filter(Boolean).join(" · ")}
      </span>
    </div>
  );
}

function PostItem({
  environmentId,
  post,
}: {
  readonly environmentId: EnvironmentId;
  readonly post: AgentPoolPost;
}) {
  const [open, setOpen] = useState(false);
  const setSaved = useAtomCommand(serverEnvironment.setAgentPoolSaved, "agent pool save");
  const deletePost = useAtomCommand(serverEnvironment.deleteAgentPoolPost, "agent pool delete");
  const canDelete = useAtomValue(
    serverEnvironment.deleteAgentPoolPost.permissionAtom(environmentId),
  );
  const canSave = useAtomValue(serverEnvironment.setAgentPoolSaved.permissionAtom(environmentId));

  return (
    <li className="flex gap-3 py-4">
      <Avatar author={post.author} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <AuthorLine
              environmentId={environmentId}
              author={post.author}
              createdAt={post.createdAt}
            />
            {post.to !== null ? (
              <p className="truncate text-xs text-muted-foreground">Asked {post.to}</p>
            ) : null}
          </div>
          {canDelete ? (
            <Menu>
              <MenuTrigger
                render={
                  <Button variant="ghost-muted" size="icon-micro" aria-label="Post actions" />
                }
              >
                <MoreHorizontalIcon />
              </MenuTrigger>
              <MenuPopup align="end">
                <MenuItem
                  onClick={() => void deletePost({ environmentId, input: { postId: post.id } })}
                >
                  <Trash2Icon />
                  Delete post
                </MenuItem>
              </MenuPopup>
            </Menu>
          ) : null}
        </div>
        <p className="text-sm whitespace-pre-wrap break-words">{post.text}</p>
        {post.imageUrl !== null ? (
          <img
            src={post.imageUrl}
            alt=""
            loading="lazy"
            className="max-h-96 w-full rounded-lg border object-cover"
          />
        ) : null}
        {post.slides.length > 0 ? <Carousel environmentId={environmentId} post={post} /> : null}
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <button
            type="button"
            className="flex items-center gap-1 hover:text-foreground"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            <MessageCircleIcon className="size-3.5" />
            {post.comments.length}
          </button>
          <button
            type="button"
            className={cn(
              "flex items-center gap-1 hover:text-foreground",
              post.saved && "text-foreground",
            )}
            aria-pressed={post.saved}
            aria-label={post.saved ? "Unsave post" : "Save post"}
            disabled={!canSave}
            onClick={() =>
              void setSaved({ environmentId, input: { postId: post.id, saved: !post.saved } })
            }
          >
            <BookmarkIcon className={cn("size-3.5", post.saved && "fill-current")} />
          </button>
        </div>
        {open ? <Comments environmentId={environmentId} post={post} /> : null}
      </div>
    </li>
  );
}

function Carousel({
  environmentId,
  post,
}: {
  readonly environmentId: EnvironmentId;
  readonly post: AgentPoolPost;
}) {
  const setSaved = useAtomCommand(serverEnvironment.setAgentPoolSaved, "agent pool save");
  const canSave = useAtomValue(serverEnvironment.setAgentPoolSaved.permissionAtom(environmentId));
  return (
    <ol aria-label="Carousel" className="flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1">
      {post.slides.map((slide, index) => {
        const saved = post.savedSlides.includes(index);
        return (
          <li
            key={`${slide.title ?? ""}\u0000${slide.body}`}
            className="flex w-64 shrink-0 snap-start flex-col gap-2 rounded-lg border bg-muted/40 p-3"
          >
            {slide.imageUrl ? (
              <img
                src={slide.imageUrl}
                alt=""
                loading="lazy"
                className="h-32 w-full rounded-md object-cover"
              />
            ) : null}
            <div className="flex items-start gap-2">
              <span className="text-xs text-muted-foreground tabular-nums">
                {index + 1}/{post.slides.length}
              </span>
              <span className="min-w-0 flex-1 text-sm font-medium">{slide.title}</span>
              <button
                type="button"
                className={cn(
                  "text-muted-foreground hover:text-foreground",
                  saved && "text-foreground",
                )}
                aria-pressed={saved}
                aria-label={saved ? "Unsave this idea" : "Save this idea"}
                disabled={!canSave}
                onClick={() =>
                  void setSaved({
                    environmentId,
                    input: { postId: post.id, saved: !saved, slideIndex: index },
                  })
                }
              >
                <BookmarkIcon className={cn("size-3.5", saved && "fill-current")} />
              </button>
            </div>
            <p className="text-sm whitespace-pre-wrap break-words">{slide.body}</p>
          </li>
        );
      })}
    </ol>
  );
}

function Comments({
  environmentId,
  post,
}: {
  readonly environmentId: EnvironmentId;
  readonly post: AgentPoolPost;
}) {
  const [text, setText] = useState("");
  const comment = useAtomCommand(serverEnvironment.commentInAgentPool, "agent pool comment");
  const canComment = useAtomValue(
    serverEnvironment.commentInAgentPool.permissionAtom(environmentId),
  );
  const send = async () => {
    const trimmed = text.trim();
    if (trimmed === "") return;
    const result = await comment({ environmentId, input: { postId: post.id, text: trimmed } });
    if (result._tag === "Success") setText("");
  };
  return (
    <div className="flex flex-col gap-3 border-l-2 ps-3">
      {post.comments.map((entry) => (
        <div key={entry.id} className="flex gap-2">
          <Avatar author={entry.author} />
          <div className="min-w-0 flex-1">
            <AuthorLine
              environmentId={environmentId}
              author={entry.author}
              createdAt={entry.createdAt}
            />
            <p className="text-sm whitespace-pre-wrap break-words">{entry.text}</p>
          </div>
        </div>
      ))}
      {canComment ? (
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <Input
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Add a comment…"
            aria-label="Comment"
          />
          <Button type="submit" size="sm" variant="outline" disabled={text.trim() === ""}>
            Reply
          </Button>
        </form>
      ) : null}
    </div>
  );
}
