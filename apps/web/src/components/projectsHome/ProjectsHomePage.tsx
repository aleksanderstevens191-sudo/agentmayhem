import { useNavigate } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";

import { useSidebarProjectGroups } from "../../hooks/useSidebarProjectGroups";
import { cn } from "../../lib/utils";
import { useQuietThreadShells } from "../../state/entities";
import { AppRouteModal, AppRouteModalClose } from "../AppRouteModal";
import { ProjectFavicon } from "../ProjectFavicon";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { derivePhysicalProjectKey } from "@t3tools/client-runtime/state/project-grouping";
import { openNewProjectDialog } from "./NewProjectDialog";
import { ProjectDetail } from "./ProjectOverview";
import { selectProjectThreads } from "./ProjectsHome.logic";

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
