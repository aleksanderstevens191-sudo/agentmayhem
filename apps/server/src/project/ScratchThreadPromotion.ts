import {
  CommandId,
  type OrchestrationV2ThreadShell,
  ProjectId,
  type RunId,
  type ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { threadHasUnfinishedWork } from "../orchestration-v2/Orchestrator.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ScheduledTaskService from "../scheduledTasks/ScheduledTaskService.ts";
import * as ManagedProjectFolders from "./ManagedProjectFolders.ts";
import * as ProjectService from "./ProjectService.ts";

export class ScratchThreadPromotionError extends Schema.TaggedError<ScratchThreadPromotionError>()(
  "ScratchThreadPromotionError",
  {
    reason: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return this.reason;
  }
}

export class ScratchThreadPromotion extends Context.Service<
  ScratchThreadPromotion,
  {
    /**
     * Turns a No project thread's folder into a project, in place, and moves every
     * thread working in that folder into it. Running it again finishes a partial move.
     */
    readonly promote: (input: {
      readonly threadId: ThreadId;
    }) => Effect.Effect<{ readonly projectId: ProjectId }, ScratchThreadPromotionError>;
    /** The folder `promote` would turn into a project; fails like `promote` for any other thread. */
    readonly folderOf: (input: {
      readonly threadId: ThreadId;
    }) => Effect.Effect<string, ScratchThreadPromotionError>;
    /**
     * `promote`, but a thread whose own turn is running moves once that turn ends,
     * so its agent can ask for the move mid-turn.
     */
    readonly promoteWhenTurnEnds: (input: {
      readonly threadId: ThreadId;
    }) => Effect.Effect<
      { readonly projectId: ProjectId } | { readonly movesWhenTurnEnds: true },
      ScratchThreadPromotionError
    >;
  }
>()("t3/project/ScratchThreadPromotion") {}

const TURN_END_WAIT_MS = 24 * 60 * 60 * 1_000;

const make = Effect.gen(function* () {
  const managedFolders = yield* ManagedProjectFolders.ManagedProjectFolders;
  const projects = yield* ProjectService.ProjectService;
  const threads = yield* ThreadManagementService.ThreadManagementService;
  const scheduledTasks = yield* ScheduledTaskService.ScheduledTaskService;
  const random = yield* SecureRandom.SecureRandom;
  const layerScope = yield* Effect.scope;
  const path = yield* Path.Path;
  const fileSystem = yield* FileSystem.FileSystem;
  const realPath = (folder: string) =>
    fileSystem.realPath(folder).pipe(Effect.orElseSucceed(() => folder));

  const fail = (reason: string) => (cause: unknown) =>
    new ScratchThreadPromotionError({ reason, cause });

  const resolve = Effect.fn("ScratchThreadPromotion.resolve")(function* (threadId: ThreadId) {
    const thread = yield* threads.getThreadShell(threadId).pipe(
      Effect.mapError(fail("Could not read the thread.")),
      Effect.filterOrFail(
        (shell) => shell !== null,
        () => new ScratchThreadPromotionError({ reason: "Thread not found." }),
      ),
    );
    const project = yield* projects
      .getById(thread.projectId)
      .pipe(Effect.mapError(fail("Could not read the thread's project.")));
    const folder = thread.worktreePath ?? Option.getOrUndefined(project)?.workspaceRoot;
    const scratchRoot = Option.getOrUndefined(yield* managedFolders.scratchRoot);
    const isScratch = yield* managedFolders.isScratchProject(thread.projectId);
    // A thread already rooted at its folder is a partial earlier promotion; finish it.
    const alreadyPromoted =
      Option.isSome(project) && project.value.workspaceRoot === folder && !isScratch;
    if (
      folder === undefined ||
      scratchRoot === undefined ||
      (yield* realPath(path.dirname(folder))) !== (yield* realPath(scratchRoot)) ||
      !(isScratch || alreadyPromoted)
    ) {
      return yield* new ScratchThreadPromotionError({
        reason: "Only a No project thread with its own folder can become a project.",
      });
    }
    return { thread, folder, isScratch };
  });

  const folderOf: ScratchThreadPromotion["Service"]["folderOf"] = Effect.fn(
    "ScratchThreadPromotion.folderOf",
  )(function* (input) {
    return (yield* resolve(input.threadId)).folder;
  });

  const promote: ScratchThreadPromotion["Service"]["promote"] = Effect.fn(
    "ScratchThreadPromotion.promote",
  )(function* (input) {
    const { thread, folder, isScratch } = yield* resolve(input.threadId);

    const snapshot = yield* Effect.flatten(
      threads.readShellSnapshot({ worktreePath: folder }),
    ).pipe(Effect.mapError(fail("Could not read the threads in this folder.")));
    const moveSet = new Map<ThreadId, OrchestrationV2ThreadShell>();
    if (isScratch) moveSet.set(thread.id, thread);
    for (const candidate of [...snapshot.threads, ...snapshot.archivedThreads]) {
      if (yield* managedFolders.isScratchProject(candidate.projectId)) {
        moveSet.set(candidate.id, candidate);
      }
    }

    for (const candidate of moveSet.values()) {
      const records = yield* threads
        .getThreadRecords(candidate.id, ["runs", "runtimeRequests"], { turnItemTypes: [] })
        .pipe(Effect.mapError(fail(`Could not read "${candidate.title}".`)));
      if (threadHasUnfinishedWork(records)) {
        return yield* new ScratchThreadPromotionError({
          reason: `"${candidate.title}" is still working. Finish or stop it first.`,
        });
      }
    }

    return yield* Effect.uninterruptible(
      Effect.gen(function* () {
        const projectId = yield* createProject(thread.title, folder);
        yield* scheduledTasks
          .moveThreadTasks({ threadIds: [...moveSet.keys()], projectId })
          .pipe(Effect.mapError(fail("Could not move the thread's scheduled tasks.")));
        for (const candidate of moveSet.values()) {
          const commandId = CommandId.make(`scratch-promotion:${yield* randomId}`);
          yield* threads
            .dispatch({
              type: "thread.project.adopt-folder",
              commandId,
              threadId: candidate.id,
              projectId,
            })
            .pipe(Effect.mapError(fail(`Could not move "${candidate.title}". Try again.`)));
        }
        return { projectId };
      }),
    );
  });

  const randomId = random.uuidV4();

  // bootstrap returns the project that already owns the folder, so retries reuse it.
  const createProject = Effect.fn("ScratchThreadPromotion.createProject")(function* (
    title: string,
    workspaceRoot: string,
  ) {
    const id = yield* randomId;
    return yield* projects
      .bootstrap({
        commandId: CommandId.make(`scratch-promotion-project:${id}`),
        projectId: ProjectId.make(id),
        title,
        workspaceRoot,
      })
      .pipe(
        Effect.map(({ project }) => project.id),
        // bootstrap reads before locking; racing creates return the winner in a conflict.
        Effect.catchTags({
          ProjectConflictError: (conflict) => Effect.succeed(conflict.conflictingProjectId),
        }),
        Effect.mapError(fail("Could not create the project.")),
      );
  });

  const promoteWhenTurnEnds: ScratchThreadPromotion["Service"]["promoteWhenTurnEnds"] = Effect.fn(
    "ScratchThreadPromotion.promoteWhenTurnEnds",
  )(function* (input) {
    const { thread } = yield* resolve(input.threadId);
    if (thread.activeRunId === null) return yield* promote(input);
    // Work queued behind this turn keeps the thread busy; wait it out too, then move.
    const moveWhenIdle = (runId?: RunId): Effect.Effect<void, ScratchThreadPromotionError> =>
      threads
        .waitForThread({
          projectId: thread.projectId,
          threadId: thread.id,
          ...(runId === undefined ? {} : { runId }),
          timeoutMs: TURN_END_WAIT_MS,
        })
        .pipe(
          Effect.mapError(fail("Could not wait for the thread's turn to end.")),
          Effect.flatMap(({ run, timedOut }) =>
            run === null || timedOut ? Effect.void : promote(input),
          ),
          Effect.catchTags({
            ScratchThreadPromotionError: (error) =>
              threads
                .getThreadRecords(thread.id, ["runs", "runtimeRequests"], { turnItemTypes: [] })
                .pipe(
                  Effect.mapError(fail("Could not read the thread.")),
                  Effect.flatMap((records) =>
                    threadHasUnfinishedWork(records) ? moveWhenIdle() : Effect.fail(error),
                  ),
                ),
          }),
        );
    yield* moveWhenIdle(thread.activeRunId).pipe(
      Effect.ignoreCause({ log: true }),
      Effect.forkIn(layerScope),
    );
    return { movesWhenTurnEnds: true } as const;
  });

  return ScratchThreadPromotion.of({ promote, folderOf, promoteWhenTurnEnds });
});

export const layer = Layer.effect(ScratchThreadPromotion, make);
