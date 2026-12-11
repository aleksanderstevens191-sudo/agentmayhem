import {
  type ProjectId,
  SourceControlProviderKind,
  type SourceControlPublishRepositoryResult,
  type SourceControlRepositoryVisibility,
  type ThreadId,
} from "@t3tools/contracts";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as SourceControlRepositoryService from "../sourceControl/SourceControlRepositoryService.ts";
import * as GitVcsDriver from "../vcs/GitVcsDriver.ts";
import { describeCommitFailure } from "./ManagedProjectFolders.ts";
import * as ScratchThreadPromotion from "./ScratchThreadPromotion.ts";

export class ScratchRepositoryError extends Schema.TaggedError<ScratchRepositoryError>()(
  "ScratchRepositoryError",
  {
    reason: Schema.String,
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    return this.reason;
  }
}

export type ScratchRepositoryResult = SourceControlPublishRepositoryResult & {
  /** Set when the first commit failed; the repository exists but nothing was pushed. */
  readonly commitError?: string;
  readonly project: { readonly projectId: ProjectId } | { readonly movesWhenTurnEnds: true };
};

export class ScratchRepository extends Context.Service<
  ScratchRepository,
  {
    /**
     * Gives a No project thread's folder a new GitHub repository: git init and a
     * first commit when missing, create and push, then make the folder a project.
     */
    readonly create: (input: {
      readonly threadId: ThreadId;
      readonly repository: string;
      readonly visibility: SourceControlRepositoryVisibility;
    }) => Effect.Effect<ScratchRepositoryResult, ScratchRepositoryError>;
  }
>()("t3/project/ScratchRepository") {}

const make = Effect.gen(function* () {
  const promotion = yield* ScratchThreadPromotion.ScratchThreadPromotion;
  const repositories = yield* SourceControlRepositoryService.SourceControlRepositoryService;
  const git = yield* GitVcsDriver.GitVcsDriver;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const fail = (reason: string) => (cause: unknown) =>
    new ScratchRepositoryError({ reason, cause });

  const ensureFirstCommit = Effect.fn("ScratchRepository.ensureFirstCommit")(function* (
    cwd: string,
  ) {
    // The scratch root is kept outside every checkout, so only the folder's own .git counts.
    if (
      !(yield* fileSystem.exists(path.join(cwd, ".git")).pipe(Effect.orElseSucceed(() => false)))
    ) {
      const branch =
        (yield* git
          .readConfigValue(cwd, "init.defaultBranch")
          .pipe(Effect.orElseSucceed(() => null))) ?? "main";
      yield* git.execute({
        operation: "ScratchRepository.init",
        cwd,
        args: ["init", `--initial-branch=${branch}`],
        timeoutMs: 10_000,
      });
    }
    const hasHead = yield* git
      .execute({
        operation: "ScratchRepository.headCheck",
        cwd,
        args: ["rev-parse", "--verify", "HEAD"],
      })
      .pipe(
        Effect.as(true),
        Effect.orElseSucceed(() => false),
      );
    if (hasHead) return undefined;
    yield* git.execute({
      operation: "ScratchRepository.add",
      cwd,
      args: ["add", "--all"],
      timeoutMs: 60_000,
    });
    const commit = yield* git.execute({
      operation: "ScratchRepository.commit",
      cwd,
      args: ["commit", "--allow-empty", "--message", "Initial commit"],
      allowNonZeroExit: true,
      timeoutMs: 30_000,
    });
    return commit.exitCode === 0 ? undefined : describeCommitFailure(commit.stderr);
  });

  const create: ScratchRepository["Service"]["create"] = Effect.fn("ScratchRepository.create")(
    function* (input) {
      const cwd = yield* promotion
        .folderOf({ threadId: input.threadId })
        .pipe(Effect.mapError((error) => new ScratchRepositoryError({ reason: error.reason })));
      const commitError = yield* ensureFirstCommit(cwd).pipe(
        Effect.mapError(fail("Could not make this folder a git repository.")),
      );
      const published = yield* repositories
        .publishRepository({
          cwd,
          provider: SourceControlProviderKind.make("github"),
          repository: input.repository,
          visibility: input.visibility,
        })
        .pipe(Effect.mapError((error) => new ScratchRepositoryError({ reason: error.detail })));
      const project = yield* promotion
        .promoteWhenTurnEnds({ threadId: input.threadId })
        .pipe(Effect.mapError((error) => new ScratchRepositoryError({ reason: error.reason })));
      return {
        ...published,
        ...(commitError === undefined ? {} : { commitError }),
        project,
      };
    },
  );

  return ScratchRepository.of({ create });
});

export const layer = Layer.effect(ScratchRepository, make);
